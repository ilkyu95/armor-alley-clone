; ---------------------------------------------------------------------------
; NIGHT ROTOR - MSX2 test game (16K ROM cartridge, pasmo syntax)
;
; Exercises the pieces a real MSX2 game needs:
;   SCREEN 5 (G4, 256x212, 16 of 512 colours), V9938 commands (HMMV/PSET),
;   palette, sprite mode 2 with per-line colours, VBlank-driven main loop,
;   BIOS input (keyboard + joystick) and PSG sound effects.
; ---------------------------------------------------------------------------

; --- BIOS / system -----------------------------------------------------------
CGTABL	equ 0004h		; address of the BIOS 8x8 font
WRTPSG	equ 0093h		; A = register, E = value
GTSTCK	equ 00D5h		; A = 0 cursors / 1 joystick -> A = direction 0..8
GTTRIG	equ 00D8h		; A = 0 space / 1 joystick button -> A = 0FFh if down
HTIMI	equ 0FD9Fh		; VBlank hook
RG0SAV	equ 0F3DFh
RG1SAV	equ 0F3E0h
RG9SAV	equ 0FFE8h

; --- VDP ---------------------------------------------------------------------
VDP_DATA equ 98h
VDP_CTRL equ 99h
VDP_PAL	equ 9Ah
VDP_IND	equ 9Bh

SCT	equ 7400h		; sprite colour table (SAT - 200h)
SAT	equ 7600h		; sprite attribute table
SPT	equ 7800h		; sprite pattern generator table

HIDE_Y	equ 220			; off-screen Y
END_Y	equ 216			; Y that terminates the sprite list in mode 2

; --- game constants ----------------------------------------------------------
NBUL	equ 4
NEN	equ 6
NSPR	equ 1 + NBUL + NEN
GROUND_Y equ 180

; --- RAM ---------------------------------------------------------------------
RAM	equ 0C000h
vbl	equ RAM+0		; set by the VBlank hook
frame	equ RAM+1
seed	equ RAM+2		; 2 bytes
px	equ RAM+4
py	equ RAM+5
cool	equ RAM+6		; fire cooldown
invuln	equ RAM+7		; invulnerability frames after a hit
lives	equ RAM+8
score	equ RAM+9		; 2 bytes BCD, in tens
spawnt	equ RAM+11		; frames until next spawn
spawni	equ RAM+12		; current spawn interval
shott	equ RAM+13		; shot sfx timer
noiset	equ RAM+14		; explosion sfx timer
txtcol	equ RAM+15		; text colour * 11h
hillh	equ RAM+16
bullets	equ RAM+20h		; NBUL * (active, x, y)
enemies	equ RAM+30h		; NEN * (state, x, y, dy, speed)
cmdbuf	equ RAM+60h		; 11 bytes: R#36..R#46
satbuf	equ RAM+70h		; NSPR * 4 + 1

; enemy state: 0 = free, 1 = alive, 2.. = exploding (counts down)
EXPL_T	equ 14

; ---------------------------------------------------------------------------
	org 4000h
	db "AB"
	dw start
	dw 0, 0, 0, 0, 0, 0

start:
	di
	ld sp,0F380h
	ld hl,RAM
	ld de,RAM+1
	ld bc,0FFh
	ld (hl),0
	ldir
	ld a,0C3h		; JP hook
	ld (HTIMI),a
	ld hl,hook
	ld (HTIMI+1),hl
	ld a,3
	ld (lives),a
	call vdp_init
	call snd_init

; --- title -------------------------------------------------------------------
title:
	call hide_all
	call draw_bg
	call draw_hud
	ld bc,40*256+60		; x = 40, y = 60
	ld de,176*256+56
	xor a
	call rect
	call vwait
	ld a,0EEh
	ld (txtcol),a
	ld hl,s_title
	ld de,72*128+44
	call print
	ld a,0FFh
	ld (txtcol),a
	ld hl,s_sub
	ld de,88*128+36
	call print
	ld hl,s_push
	ld de,100*128+36
	call print
	call wait_trig

; --- new game ----------------------------------------------------------------
	ld hl,px
	ld de,px+1
	ld bc,satbuf-px-1
	ld (hl),0
	ldir
	ld a,32
	ld (px),a
	ld a,80
	ld (py),a
	ld a,3
	ld (lives),a
	ld a,50
	ld (spawni),a
	ld (spawnt),a
	call draw_bg
	call draw_hud
	ld a,r
	ld l,a
	ld a,(frame)
	or 1
	ld h,a
	ld (seed),hl

game:
	call wait_vbl
	call flush_sat
	call twinkle
	call player
	call bullets_upd
	call enemies_upd
	call spawn
	call collide
	call build_sat
	call sound
	ld a,(lives)
	or a
	jr nz,game

; --- game over ---------------------------------------------------------------
	ld bc,64*256+84
	ld de,128*256+24
	xor a
	call rect
	call vwait
	ld hl,s_over
	ld de,92*128+48
	call print
	ld b,60
go1:	push bc
	call frame_idle
	pop bc
	djnz go1
	call wait_trig
	jp title

s_title: db "NIGHT ROTOR",0
s_sub:	db "MSX2 TEST GAME",0
s_push:	db "PUSH SPACE KEY",0
s_over:	db "GAME OVER",0
s_score: db "SCORE ",0
s_life:	db "LIFE ",0

; ---------------------------------------------------------------------------
; Frame timing
; ---------------------------------------------------------------------------
hook:				; called from the BIOS ISR on VBlank; keep A
	push af
	ld a,1
	ld (vbl),a
	pop af
	ret

wait_vbl:
	xor a
	ld (vbl),a
wv1:	halt
	ld a,(vbl)
	or a
	jr z,wv1
	ld hl,frame
	inc (hl)
	ret

frame_idle:			; one frame with no game logic
	call wait_vbl
	call flush_sat
	call twinkle
	jp sound

wait_trig:			; wait for release, then for a press
wt1:	call frame_idle
	call trig
	jr nz,wt1
wt2:	call frame_idle
	call trig
	jr z,wt2
	ret

trig:				; NZ if space or joystick button is down
	xor a
	call GTTRIG
	or a
	ret nz
	ld a,1
	call GTTRIG
	or a
	ret

; ---------------------------------------------------------------------------
; Game logic
; ---------------------------------------------------------------------------
player:
	xor a
	call GTSTCK
	or a
	jr nz,pl1
	ld a,1
	call GTSTCK
pl1:	add a,a
	ld e,a
	ld d,0
	ld hl,dirtab
	add hl,de
	ld a,(px)
	add a,(hl)
	cp 240
	jr nc,pl2
	ld (px),a
pl2:	inc hl
	ld a,(py)
	add a,(hl)
	cp 10
	jr c,pl3
	cp GROUND_Y-16
	jr nc,pl3
	ld (py),a
pl3:	ld a,(cool)
	or a
	jr z,pl4
	dec a
	ld (cool),a
	ret
pl4:	call trig
	ret z
	ld hl,bullets
	ld b,NBUL
pl5:	ld a,(hl)
	or a
	jr z,pl6
	inc hl
	inc hl
	inc hl
	djnz pl5
	ret
pl6:	ld (hl),1
	inc hl
	ld a,(px)
	add a,14
	ld (hl),a
	inc hl
	ld a,(py)
	add a,6
	ld (hl),a
	ld a,8
	ld (cool),a
	ld (shott),a
	ret

dirtab:	db 0,0, 0,-2, 2,-2, 2,0, 2,2, 0,2, -2,2, -2,0, -2,-2

bullets_upd:
	ld hl,bullets
	ld b,NBUL
bu1:	ld a,(hl)
	or a
	jr z,bu2
	inc hl
	ld a,(hl)
	add a,6
	ld (hl),a
	dec hl
	jr nc,bu2
	ld (hl),0		; left the screen
bu2:	inc hl
	inc hl
	inc hl
	djnz bu1
	ret

enemies_upd:
	ld ix,enemies
	ld b,NEN
eu1:	ld a,(ix+0)
	or a
	jr z,eu6
	cp 1
	jr z,eu3
	dec a			; exploding
	cp 1
	jr nz,eu2
	xor a
eu2:	ld (ix+0),a
	jr eu6
eu3:	ld a,(ix+1)
	sub (ix+4)
	jr c,eu5
	ld (ix+1),a
	ld a,(ix+2)
	add a,(ix+3)
	ld (ix+2),a
	cp 12
	jr c,eu4
	cp GROUND_Y-20
	jr c,eu6
eu4:	ld a,(ix+3)		; bounce
	neg
	ld (ix+3),a
	jr eu6
eu5:	ld (ix+0),0		; escaped past the left edge
eu6:	ld de,5
	add ix,de
	djnz eu1
	ret

spawn:
	ld hl,spawnt
	dec (hl)
	ret nz
	ld a,(spawni)
	ld (hl),a
	ld ix,enemies
	ld b,NEN
	ld de,5
sp1:	ld a,(ix+0)
	or a
	jr z,sp2
	add ix,de
	djnz sp1
	ret
sp2:	ld (ix+0),1
	ld (ix+1),255
	call rand
	and 127
	add a,16
	ld (ix+2),a
	call rand
	and 3
	cp 3
	jr nz,sp3
	xor a
sp3:	dec a			; -1, 0 or 1
	ld (ix+3),a
	call rand
	and 1
	inc a
	ld (ix+4),a
	ret

collide:
	ld ix,enemies
	ld b,NEN
co1:	push bc
	ld a,(ix+0)
	cp 1
	jr nz,co7
	ld hl,bullets		; --- bullets vs this enemy
	ld c,NBUL
co2:	ld a,(hl)
	or a
	jr z,co3
	inc hl
	ld a,(hl)
	dec hl
	sub (ix+1)
	add a,8
	cp 22
	jr nc,co3
	inc hl
	inc hl
	ld a,(hl)
	dec hl
	dec hl
	sub (ix+2)
	cp 14
	jr nc,co3
	ld (hl),0
	call kill
	jr co7
co3:	inc hl
	inc hl
	inc hl
	dec c
	jr nz,co2
	ld a,(invuln)		; --- player vs this enemy
	or a
	jr nz,co7
	ld a,(px)
	sub (ix+1)
	jr nc,co4
	neg
co4:	cp 12
	jr nc,co7
	ld a,(py)
	sub (ix+2)
	jr nc,co5
	neg
co5:	cp 11
	jr nc,co7
	ld (ix+0),EXPL_T
	ld a,15
	ld (noiset),a
	ld a,120
	ld (invuln),a
	ld hl,lives
	dec (hl)
	call draw_lives
co7:	pop bc
	ld de,5
	add ix,de
	dec b
	jp nz,co1
	ret

kill:
	ld (ix+0),EXPL_T
	ld a,15
	ld (noiset),a
	ld a,(score)
	add a,1
	daa
	ld (score),a
	ld a,(score+1)
	adc a,0
	daa
	ld (score+1),a
	ld a,(spawni)		; speed the spawns up a little per kill
	cp 15
	jr c,draw_score
	dec a
	ld (spawni),a
	; fall through

; ---------------------------------------------------------------------------
; HUD / text
; ---------------------------------------------------------------------------
draw_score:
	ld a,0FFh
	ld (txtcol),a
	ld de,24		; x = 48, y = 0
	ld a,(score+1)
	call hex2
	ld a,(score)
	call hex2
	ld a,'0'
	jp putc
hex2:	push af
	rrca
	rrca
	rrca
	rrca
	call hex1
	pop af
hex1:	and 0Fh
	add a,'0'
	jp putc

draw_lives:
	ld a,0FFh
	ld (txtcol),a
	ld de,120		; x = 240, y = 0
	ld a,(lives)
	add a,'0'
	jp putc

draw_hud:
	ld a,0FFh
	ld (txtcol),a
	ld hl,s_score
	ld de,0
	call print
	call draw_score
	ld hl,s_life
	ld de,100		; x = 200
	call print
	jp draw_lives

print:				; HL = zero-terminated text, DE = VRAM address
	ld a,(hl)
	or a
	ret z
	call putc
	inc hl
	jr print

putc:				; A = char, DE = VRAM address (advanced by 8 pixels)
	push hl
	push bc
	push de
	ld l,a
	ld h,0
	add hl,hl
	add hl,hl
	add hl,hl
	ld bc,(CGTABL)
	add hl,bc
	ex de,hl		; DE = font, HL = VRAM
	ld b,8
pc1:	push bc
	call setwrt
	ld a,(de)
	inc de
	ld c,a
	ld b,4
pc2:	xor a
	rl c
	jr nc,pc3
	or 0F0h
pc3:	rl c
	jr nc,pc4
	or 0Fh
pc4:	push hl
	ld hl,txtcol
	and (hl)
	pop hl
	out (VDP_DATA),a
	djnz pc2
	ld bc,128
	add hl,bc
	pop bc
	djnz pc1
	pop de
	inc de
	inc de
	inc de
	inc de
	pop bc
	pop hl
	ret

; ---------------------------------------------------------------------------
; Sprites
; ---------------------------------------------------------------------------
hide_all:
	ld hl,satbuf
	ld b,NSPR*4
ha1:	ld (hl),HIDE_Y
	inc hl
	djnz ha1
	ld (hl),END_Y
	ret

build_sat:
	ld hl,satbuf
	ld c,HIDE_Y		; --- player (blinks while invulnerable)
	ld a,(invuln)
	or a
	jr z,bs1
	dec a
	ld (invuln),a
	and 4
	jr nz,bs2
bs1:	ld a,(py)
	dec a			; sprites are displayed one line below Y
	ld c,a
bs2:	ld (hl),c
	inc hl
	ld a,(px)
	ld (hl),a
	inc hl
	ld a,(frame)
	and 2
	add a,a			; PAT_HELI_A (0) or PAT_HELI_B (4)
	ld (hl),a
	inc hl
	inc hl
	ld de,bullets		; --- bullets
	ld b,NBUL
bs3:	ld a,(de)
	inc de
	ld c,HIDE_Y
	or a
	jr z,bs4
	inc de
	ld a,(de)
	dec de
	dec a
	ld c,a
bs4:	ld (hl),c
	inc hl
	ld a,(de)
	ld (hl),a
	inc hl
	ld (hl),PAT_BULLET
	inc hl
	inc hl
	inc de
	inc de
	djnz bs3
	ld ix,enemies		; --- enemies / explosions
	ld b,NEN
bs5:	ld a,(ix+0)
	ld c,HIDE_Y
	ld d,PAT_ENEMY
	or a
	jr z,bs6
	ld c,(ix+2)
	dec c
	cp 1
	jr z,bs6
	ld d,PAT_EXPL_A
	cp EXPL_T/2
	jr nc,bs6
	ld d,PAT_EXPL_B
bs6:	ld (hl),c
	inc hl
	ld a,(ix+1)
	ld (hl),a
	inc hl
	ld (hl),d
	inc hl
	inc hl
	ld de,5
	add ix,de
	djnz bs5
	ld (hl),END_Y
	ret

flush_sat:
	ld hl,satbuf
	ld de,SAT
	ld bc,NSPR*4+1
	jp vwrite

; ---------------------------------------------------------------------------
; Background
; ---------------------------------------------------------------------------
draw_bg:
	ld hl,bands
bg1:	ld a,(hl)
	cp 255
	jr z,bg2
	ld c,a			; y
	inc hl
	ld e,(hl)		; height
	inc hl
	ld a,(hl)		; colour
	inc hl
	push hl
	ld b,0
	ld d,0			; width 256
	call rect
	pop hl
	jr bg1
bg2:	ld hl,0ACE1h		; fixed seed: same sky every time
	ld (seed),hl
	ld b,48			; --- stars (palette 8/9 swap = twinkle)
bg3:	push bc
	call rand
	ld b,a
	push bc
	call rand
	pop bc
	and 127
	add a,10
	ld c,a
	ld a,b
	and 1
	add a,8
	call pset
	pop bc
	djnz bg3
	ld a,24			; --- hill silhouette: random walk, 4 px columns
	ld (hillh),a
	ld b,0
bg4:	push bc
	call rand
	and 7
	sub 4
	ld c,a
	ld a,(hillh)
	add a,c
	cp 8
	jr nc,bg5
	ld a,8
bg5:	cp 44
	jr c,bg6
	ld a,44
bg6:	ld (hillh),a
	ld e,a
	ld a,GROUND_Y
	sub e
	pop bc
	ld c,a
	push bc
	ld d,4
	ld a,6
	call rect
	pop bc
	ld a,b
	add a,4
	ld b,a
	jr nz,bg4
	jp vwait

bands:	; y, height, colour
	db 0,8,0
	db 8,44,1
	db 52,40,2
	db 92,36,3
	db 128,30,4
	db 158,22,5
	db GROUND_Y,2,10
	db GROUND_Y+2,30,7
	db 255

twinkle:
	ld a,(frame)
	and 31
	ret nz
	ld a,(frame)
	and 32
	ld hl,pal_tw_a
	jr z,tw1
	ld hl,pal_tw_b
tw1:	di
	ld a,8
	out (VDP_CTRL),a
	ld a,16+80h
	out (VDP_CTRL),a
	ld bc,4*256+VDP_PAL
	otir
	ei
	ret
pal_tw_a: db 77h,07h, 33h,03h
pal_tw_b: db 33h,03h, 77h,07h

; ---------------------------------------------------------------------------
; Sound (PSG): channel A = shot, channel C noise = explosion
; ---------------------------------------------------------------------------
snd_init:
	ld hl,snd_tab
si1:	ld a,(hl)
	cp 255
	ret z
	inc hl
	ld e,(hl)
	inc hl
	push hl
	call WRTPSG
	pop hl
	jr si1
snd_tab: db 8,0, 9,0, 10,0, 1,0, 6,16, 7,9Eh, 255

sound:
	ld a,(shott)
	or a
	jr z,so2
	dec a
	ld (shott),a
	jr z,so1
	ld b,a			; falling pitch: period grows as the timer runs out
	ld a,8
	sub b
	add a,a
	add a,a
	add a,a
	add a,a
	add a,30h
	ld e,a
	xor a
	call WRTPSG
	ld a,(shott)
	add a,5
	ld e,a
	ld a,8
	call WRTPSG
	jr so2
so1:	ld e,0
	ld a,8
	call WRTPSG
so2:	ld a,(noiset)
	or a
	ret z
	dec a
	ld (noiset),a
	ld e,a
	ld a,10
	jp WRTPSG

; ---------------------------------------------------------------------------
; Utilities
; ---------------------------------------------------------------------------
rand:				; 16-bit xorshift -> A (also in L); trashes HL
	ld hl,(seed)
	ld a,h
	rra
	ld a,l
	rra
	xor h
	ld h,a
	ld a,l
	rra
	ld a,h
	rra
	xor l
	ld l,a
	xor h
	ld h,a
	ld (seed),hl
	ret

; ---------------------------------------------------------------------------
; VDP (V9938)
; ---------------------------------------------------------------------------
vdp_init:
	ld hl,reg_tab
vi1:	ld a,(hl)
	cp 255
	jr z,vi2
	ld c,a
	inc hl
	ld b,(hl)
	inc hl
	call wrreg
	jr vi1
vi2:	ld a,(RG9SAV)		; keep the machine's 50/60 Hz setting
	and 2
	or 80h			; 212 lines
	ld (RG9SAV),a
	ld b,a
	ld c,9
	call wrreg
	ld a,6
	ld (RG0SAV),a
	xor a			; --- palette
	out (VDP_CTRL),a
	ld a,16+80h
	out (VDP_CTRL),a
	ld hl,palette
	ld bc,32*256+VDP_PAL
	otir
	ld hl,SPR_PATTERNS	; --- sprite patterns
	ld de,SPT
	ld bc,SPR_BYTES
	call vwrite
	ld hl,COL_HELI_A	; --- per-slot sprite colours
	ld de,SCT
	ld bc,16
	call vwrite
	ld a,NBUL
	ld hl,COL_BULLET
	ld de,SCT+16
	call vcols
	ld a,NEN
	ld hl,COL_ENEMY
	ld de,SCT+16*(1+NBUL)
	call vcols
	call hide_all
	call flush_sat
	ld bc,62h*256+1		; display on, VBlank IRQ on, 16x16 sprites
	ld a,b
	ld (RG1SAV),a
	call wrreg
	ei
	ret

vcols:				; A = slots, HL = 16 colour bytes, DE = VRAM
vc1:	push af
	push hl
	push de
	ld bc,16
	call vwrite
	pop hl
	ld bc,16
	add hl,bc
	ex de,hl
	pop hl
	pop af
	dec a
	jr nz,vc1
	ret

reg_tab: ; register, value
	db 0,06h		; G4 (SCREEN 5)
	db 1,22h		; display off while setting up
	db 2,1Fh		; bitmap page 0
	db 5,0EFh		; SAT = 7600h
	db 11,00h
	db 6,0Fh		; sprite patterns = 7800h
	db 7,00h		; border black
	db 8,08h		; 64K VRAM chips, sprites on, colour 0 transparent
	db 14,00h
	db 15,00h		; status register 0 (the BIOS ISR expects this)
	db 23,00h		; no vertical scroll
	db 255

palette: ; 0RRR0BBB, 00000GGG
	db 00h,00h		; 0 black
	db 01h,00h		; 1 sky (top)
	db 02h,00h		; 2
	db 13h,00h		; 3
	db 24h,01h		; 4
	db 43h,02h		; 5 horizon glow
	db 12h,01h		; 6 hills
	db 01h,02h		; 7 ground
	db 77h,07h		; 8 star A
	db 33h,03h		; 9 star B
	db 22h,06h		; A helicopter body
	db 37h,06h		; B cockpit
	db 66h,06h		; C rotor
	db 71h,01h		; D enemy
	db 70h,05h		; E orange
	db 77h,07h		; F white

wrreg:				; B = value, C = register
	di
	ld a,b
	out (VDP_CTRL),a
	ld a,c
	or 80h
	out (VDP_CTRL),a
	ei
	ret

setwrt:				; set VRAM write address HL (0..FFFFh); keeps HL
	ld a,h
	rlca
	rlca
	and 3
	di
	out (VDP_CTRL),a
	ld a,14+80h
	out (VDP_CTRL),a
	ld a,l
	out (VDP_CTRL),a
	ld a,h
	and 3Fh
	or 40h
	out (VDP_CTRL),a
	ei
	ret

vwrite:				; copy BC bytes from HL to VRAM address DE
	ex de,hl
	call setwrt
	ex de,hl
vw1:	ld a,(hl)
	out (VDP_DATA),a
	inc hl
	dec bc
	ld a,b
	or c
	jr nz,vw1
	ret

vwait:				; wait until the VDP command engine is idle
	di
	ld a,2
	out (VDP_CTRL),a
	ld a,15+80h
	out (VDP_CTRL),a
	in a,(VDP_CTRL)		; S#2, bit 0 = CE
	push af
	xor a
	out (VDP_CTRL),a
	ld a,15+80h
	out (VDP_CTRL),a
	pop af
	ei
	rra
	jr c,vwait
	ret

vdpcmd:				; HL -> 11 bytes for R#36..R#46 (last one = command)
	call vwait
	di
	ld a,36
	out (VDP_CTRL),a
	ld a,17+80h
	out (VDP_CTRL),a
	ld bc,11*256+VDP_IND
	otir
	ei
	ret

rect:				; fill: B = x, C = y, D = width (0 = 256), E = height, A = colour
	ld hl,cmdbuf
	ld (hl),b
	inc hl
	ld (hl),0
	inc hl
	ld (hl),c
	inc hl
	ld (hl),0
	inc hl
	ld (hl),d
	inc hl
	ld b,a
	ld a,d
	or a
	ld a,0
	jr nz,re1
	inc a
re1:	ld (hl),a
	inc hl
	ld (hl),e
	inc hl
	ld (hl),0
	inc hl
	ld a,b			; HMMV writes whole bytes: colour in both nibbles
	rlca
	rlca
	rlca
	rlca
	or b
	ld (hl),a
	inc hl
	ld (hl),0
	inc hl
	ld (hl),0C0h		; HMMV
	ld hl,cmdbuf
	jr vdpcmd

pset:				; B = x, C = y, A = colour
	ld hl,cmdbuf
	ld (hl),b
	inc hl
	ld (hl),0
	inc hl
	ld (hl),c
	inc hl
	ld (hl),0
	ld (cmdbuf+8),a
	xor a
	ld (cmdbuf+9),a
	ld a,50h		; PSET
	ld (cmdbuf+10),a
	ld hl,cmdbuf
	jr vdpcmd

	include "../build/sprites.inc"

	ds 8000h-$		; pad to 16K
