; TARGET (1 = MSX1, 2 = MSX2, 3 = MSX2+) is defined by the Makefile, which
; puts a "TARGET = n" line in front of this file.
; Hardware routines for SDCC (z80, __sdcccall(1): 8-bit arg in A, 16-bit in
; HL, second arg in L or DE; 8-bit result in A). IX is never touched.
	.module lib

	.area _DATA
_ticks::	.ds 1		; incremented on every VBlank
_txt_addr::	.ds 2		; VRAM address of the next character
_txt_col::	.ds 1		; text colour * 11h
_camx::		.ds 2		; camera x (world px of the screen's left edge)
_sat::		.ds 129		; sprite attribute buffer
_sat_n::	.ds 1
_want_kind::	.ds 32		; colour kind wanted for each sprite slot
_spr_top::	.ds 1		; arguments of spr()
_spr_pat::	.ds 1
_spr_kind::	.ds 1
_pal::		.ds 1		; 1 on a 50 Hz machine
palcnt:		.ds 1
_mus_tempo::	.ds 1		; VBlanks per sixteenth note
; music channel state: 0-1 position, 2 VBlanks left, 3 volume, 4-5 song start
; (0 = silent), 6 note volume, 7 current note
_mus_a::	.ds 8
_mus_b::	.ds 8
; sound effects, set from C: a tone sweep on channel A and noise on channel C
_sa_p::		.ds 2		; tone period
_sa_d::		.ds 1		; signed period change per VBlank
_sa_t::		.ds 1		; VBlanks left (write this last)
_sn_t::		.ds 1		; noise VBlanks left
.ifeq TARGET-3
_mus_c::	.ds 8		; FM harmony
_mus_d::	.ds 8		; FM drums
_opll::		.ds 1		; 1 when an MSX-MUSIC chip was found
_sb_p::		.ds 2		; second tone effect (PSG channel B, FM mode only)
_sb_d::		.ds 1
_sb_t::		.ds 1
_vram_hi::	.ds 1		; R#14 bits added to every VRAM address (4 = pages 2-3)
_scr::		.ds 3		; R#25, R#26, R#27 for the playfield
.endif

	.area _CODE

hook::				; called by the BIOS ISR on every VBlank
	push af
	push bc
	push de
	push hl
	push ix
.ifeq TARGET-3
	ld a, #1		; top of the frame: the HUD is not scrolled
	out (0x99), a
	ld a, #0x99
	out (0x99), a
	xor a
	out (0x99), a
	ld a, #0x9A
	out (0x99), a
	xor a
	out (0x99), a
	ld a, #0x9B
	out (0x99), a
.endif
	ld hl, #_ticks
	inc (hl)
	call snd_tick
	ld a, (_pal)		; 50 Hz: six sound ticks per five VBlanks
	or a
	jr z, 1$
	ld hl, #palcnt
	dec (hl)
	jr nz, 1$
	ld (hl), #5
	call snd_tick
1$:	pop ix
	pop hl
	pop de
	pop bc
	pop af
	ret

; ---------------------------------------------------------------------------
; Sound driver, runs inside the VBlank interrupt: music channels plus the
; sound effects. Music data: (note, length) pairs, note 0 = rest, 0FFh = loop.
; PSG: channel A bass (shared with the tone effect), B melody, C noise.
; MSX2+ with MSX-MUSIC: bass, melody, harmony and drums play on the FM chip
; and the PSG is left to the effects.
; ---------------------------------------------------------------------------
snd_tick:
	ld ix, #_mus_a
	ld c, #0
	call chan
	ld ix, #_mus_b
	ld c, #1
	call chan
.ifeq TARGET-3
	ld ix, #_mus_c
	ld c, #2
	call chan
	ld ix, #_mus_d
	ld c, #3
	call chan
	ld a, (_sb_t)		; --- second tone effect on channel B
	or a
	jr z, 9$
	ld hl, (_sb_p)
	ld a, #2
	out (0xA0), a
	ld a, l
	out (0xA1), a
	ld a, #3
	out (0xA0), a
	ld a, h
	out (0xA1), a
	ld a, (_sb_d)
	ld e, a
	rlca
	sbc a, a
	ld d, a
	add hl, de
	ld (_sb_p), hl
	ld a, (_sb_t)
	dec a
	ld (_sb_t), a
	cp #12
	jr c, 8$
	ld a, #12
8$:	ld e, a
	ld a, #9
	out (0xA0), a
	ld a, e
	out (0xA1), a
9$:
.endif
	ld a, (_sa_t)		; --- tone effect on channel A
	or a
	jr z, 3$
	ld hl, (_sa_p)
	xor a
	out (0xA0), a
	ld a, l
	out (0xA1), a
	ld a, #1
	out (0xA0), a
	ld a, h
	out (0xA1), a
	ld a, (_sa_d)
	ld e, a
	rlca
	sbc a, a
	ld d, a
	add hl, de
	ld (_sa_p), hl
	ld a, (_sa_t)
	ld b, a
	cp #9
	jr c, 1$
	ld a, #8
1$:	add a, #4
	ld e, a
	ld a, #8
	out (0xA0), a
	ld a, e
	out (0xA1), a
	dec b
	ld a, b
	ld (_sa_t), a
	jr nz, 3$
	ld e, #0		; effect over: give channel A back to the bass
.ifeq TARGET-3
	ld a, (_opll)
	or a
	jr nz, 2$
.endif
	ld ix, #_mus_a
	ld c, #0
	ld a, 4 (ix)
	or 5 (ix)
	jr z, 2$
	ld a, 7 (ix)
	or a
	jr z, 2$
	call setper
	ld e, 3 (ix)
2$:	ld a, #8
	out (0xA0), a
	ld a, e
	out (0xA1), a
3$:	ld a, (_sn_t)		; --- noise effect on channel C
	or a
	ret z
	dec a
	ld (_sn_t), a
	cp #16
	jr c, 4$
	ld a, #15
4$:	ld e, a
	ld a, #10
	out (0xA0), a
	ld a, e
	out (0xA1), a
	ret

chan:				; IX = channel state, C = channel (0 bass, 1 melody, ...)
	ld a, 4 (ix)
	or 5 (ix)
	ret z
	dec 2 (ix)
	jr nz, 4$
	ld l, 0 (ix)		; next note
	ld h, 1 (ix)
	ld a, (hl)
	cp #0xFF
	jr nz, 1$
	ld l, 4 (ix)
	ld h, 5 (ix)
	ld a, (hl)
1$:	inc hl
	ld e, (hl)
	inc hl
	ld 0 (ix), l
	ld 1 (ix), h
	ld 7 (ix), a
	ld d, a
	ld a, (_mus_tempo)
	ld b, a
	xor a
2$:	add a, e
	djnz 2$
	ld 2 (ix), a
.ifeq TARGET-3
	ld a, (_opll)
	or a
	jp nz, fm_note
.endif
	ld a, d
	or a
	jr nz, 3$
	ld 3 (ix), #0		; rest
	jr 5$
3$:	call setper
	ld a, 6 (ix)
	ld 3 (ix), a
	jr 5$
4$:
.ifeq TARGET-3
	ld a, (_opll)
	or a
	ret nz
.endif
	ld a, 2 (ix)		; envelope: fade a step every 4 VBlanks
	and #3
	ret nz
	ld a, 3 (ix)
	cp #6
	ret c
	dec 3 (ix)
5$:	ld a, c			; channel A belongs to the effect while one plays
	or a
	jr nz, 6$
	ld a, (_sa_t)
	or a
	ret nz
6$:	ld a, c
	add a, #8
	out (0xA0), a
	ld a, 3 (ix)
	out (0xA1), a
	ret

setper:				; A = note, C = PSG channel: set the tone period
	add a, a
	ld e, a
	ld d, #0
	ld hl, #_note_tab
	add hl, de
	ld a, c
	add a, a
	out (0xA0), a
	ld a, (hl)
	out (0xA1), a
	ld a, c
	add a, a
	inc a
	out (0xA0), a
	inc hl
	ld a, (hl)
	out (0xA1), a
	ret

.ifeq TARGET-3
; ---- MSX-MUSIC (YM2413) ---------------------------------------------------
; FM channel = music channel (0 bass, 1 melody, 2 harmony); channel 3 is the
; rhythm section: its "note" is the drum bit mask for register 0Eh.
fm_note:			; D = note, C = channel
	ld a, c
	cp #3
	jr z, fm_drum
	add a, #0x20		; key off
	ld e, #0
	call fmw
	ld a, d
	or a
	ret z
	dec a
	ld b, #2		; note 1 = C2: block 2
1$:	cp #12
	jr c, 2$
	sub #12
	inc b
	jr 1$
2$:	add a, a
	ld e, a
	ld d, #0
	ld hl, #fnum
	add hl, de
	ld e, (hl)
	inc hl
	ld d, (hl)		; D = F-number bit 8
	ld a, c
	add a, #0x10
	call fmw
	ld a, b
	add a, a
	or d
	or #0x10		; key on
	ld e, a
	ld a, c
	add a, #0x20
	jp fmw
fm_drum:
	ld a, #0x0E
	ld e, #0x20
	call fmw
	ld a, d
	or a
	ret z
	or #0x20
	ld e, a
	ld a, #0x0E
	jp fmw

fnum:	.dw 172, 183, 194, 205, 217, 230, 244, 258, 274, 290, 307, 326

; void fm_write(u8 reg, u8 value)
_fm_write::
	ld e, l
	di
	call fmw
	ei
	ret
fmw:				; A = register, E = value; keeps BC, D, HL
	out (0x7C), a
	ex (sp), hl		; the chip needs 12 clocks here ...
	ex (sp), hl
	ld a, e
	out (0x7D), a
	ld a, #5		; ... and 84 after the data
1$:	dec a
	jr nz, 1$
	ret

; u8 fm_detect(void) - looks for an MSX-MUSIC ROM ("....OPLL" at 4018h) in
; every slot. An external FM-PAC ("PAC2OPLL") gets its ports switched on.
_fm_detect::
	push ix
	ld b, #0		; primary slot
1$:	ld c, #0		; secondary slot
2$:	ld hl, #0xFCC1		; EXPTBL
	ld e, b
	ld d, #0
	add hl, de
	ld a, (hl)
	and #0x80
	or b
	ld e, a
	ld a, c
	add a, a
	add a, a
	or e
	ld e, a			; slot id
	ld hl, #0x401C
	ld ix, #opllsig
	ld d, #4
3$:	push bc
	push de
	push hl
	ld a, e
	call 0x000C		; RDSLT
	pop hl
	pop de
	pop bc
	cp 0 (ix)
	jr nz, 5$
	inc hl
	inc ix
	dec d
	jr nz, 3$
	push de			; found: internal ("APRL") or cartridge?
	ld a, e
	ld hl, #0x4018
	call 0x000C
	pop de
	cp #0x41		; 'A'
	jr z, 4$
	push de
	ld a, e
	ld hl, #0x7FF6
	call 0x000C
	pop de
	or #1
	ld d, a
	ld a, e
	ld e, d
	ld hl, #0x7FF6
	call 0x0014		; WRSLT
4$:	ei
	pop ix
	ld a, #1
	ret
5$:	ld hl, #0xFCC1
	ld e, b
	ld d, #0
	add hl, de
	bit 7, (hl)
	jr z, 6$		; not expanded: one pass only
	inc c
	ld a, c
	cp #4
	jr c, 2$
6$:	inc b
	ld a, b
	cp #4
	jr c, 1$
	ei
	pop ix
	xor a
	ret
opllsig: .ascii "OPLL"

; u8 vdp_id(void) - VDP identification from S#1: 0 = V9938, 2 = V9958
_vdp_id::
	di
	ld a, #1
	out (0x99), a
	ld a, #0x8F
	out (0x99), a
	in a, (0x99)
	ld l, a
	xor a
	out (0x99), a
	ld a, #0x8F
	out (0x99), a
	ei
	ld a, l
	rrca
	and #0x1F
	ret

; Called by the BIOS at the start of every interrupt (H.KEYI): on the line
; interrupt below the HUD, switch the playfield's scroll position on.
_keyi::
	ld a, #1
	out (0x99), a
	ld a, #0x8F
	out (0x99), a
	in a, (0x99)
	rrca
	jr nc, 1$
	ld hl, #_scr
	ld a, (hl)
	out (0x99), a
	ld a, #0x99
	out (0x99), a
	inc hl
	ld a, (hl)
	out (0x99), a
	ld a, #0x9A
	out (0x99), a
	inc hl
	ld a, (hl)
	out (0x99), a
	ld a, #0x9B
	out (0x99), a
1$:	xor a
	out (0x99), a
	ld a, #0x8F
	out (0x99), a
	ret
.endif

_wait_vbl::
	ld hl, #_ticks
	ld a, (hl)
1$:	halt
	cp (hl)
	jr z, 1$
	ret

; void vdp_reg(u8 value, u8 reg)
_vdp_reg::
	di
	out (0x99), a
	ld a, l
	or #0x80
	out (0x99), a
	ei
	ret

; void vdp_setwrt(u16 addr) - VRAM write address 0..FFFFh. Keeps HL, DE, BC.
_vdp_setwrt::
.ifeq TARGET-1
	di
	ld a, l
	out (0x99), a
	ld a, h
	and #0x3F
	or #0x40
	out (0x99), a
	ei
	ret
.else
	ld a, h
	rlca
	rlca
	and #3
.ifeq TARGET-3
	push hl
	ld hl, #_vram_hi
	or (hl)
	pop hl
.endif
	di
	out (0x99), a
	ld a, #0x8E
	out (0x99), a
	ld a, l
	out (0x99), a
	ld a, h
	and #0x3F
	or #0x40
	out (0x99), a
	ei
	ret
.endif

; void vdp_write(const u8 *src, u16 count)
_vdp_write::
.ifeq TARGET-1
	; the TMS9918 needs about 29 T-states between two bytes
	ld c, #0x98
	ld b, e
	inc d
	ld a, e
	or a
	jr nz, 1$
	dec d
	ret z
1$:	outi
	jp nz, 1$
	dec d
	jp nz, 1$
	ret
.else
	ld c, #0x98
	ld a, e
	or a
	jr z, 1$
	ld b, e
	otir
1$:	ld a, d
	or a
	ret z
	ld b, #0
2$:	otir
	dec a
	jr nz, 2$
	ret
.endif

; void vdp_fill(u8 value, u16 count)
_vdp_fill::
	ld c, a
1$:	ld a, c
	out (0x98), a
	dec de
	ld a, d
	or e
	jr nz, 1$
	ret

.ifne TARGET-1
; void vdp_dot2(u8 value, u16 addr) - one byte at addr and at addr + 128
_vdp_dot2::
	ld c, a
	ex de, hl
	call _vdp_setwrt
	ld a, c
	out (0x98), a
	ld de, #128
	add hl, de
	call _vdp_setwrt
	ld a, c
	out (0x98), a
	ret

; u8 vdp_busy(void) - 1 while the command engine is running
_vdp_busy::
	di
	ld a, #2
	out (0x99), a
	ld a, #0x8F
	out (0x99), a
	in a, (0x99)
	ld l, a
	xor a
	out (0x99), a
	ld a, #0x8F
	out (0x99), a
	ei
	ld a, l
	and #1
	ret

; void vdp_wait(void). Keeps HL.
_vdp_wait::
	push hl
1$:	call _vdp_busy
	jr nz, 1$
	pop hl
	ret

; void vdp_cmd(const u8 *regs) - 15 bytes for R#32..R#46, waits for idle first
_vdp_cmd::
	call _vdp_wait
	di
	ld a, #32
	out (0x99), a
	ld a, #0x91
	out (0x99), a
	ld bc, #0x0F9B
	otir
	ei
	ret

; void vdp_pal(u8 first, const u8 *data) - 4 entries (8 bytes)
_vdp_pal4::
	ld b, #8
	jr pal
; void vdp_pal16(u8 first, const u8 *data) - 16 entries
_vdp_pal16::
	ld b, #32
pal:	di
	out (0x99), a
	ld a, #0x90
	out (0x99), a
	ex de, hl
	ld c, #0x9A
	otir
	ei
	ret

.endif

.ifeq TARGET-1
; void putc(u8 ch) - writes a font tile at txt_addr (name table). Any colour
; other than white (FFh) selects the highlighted copy of the font (+64).
_putc::
	ld c, a
	ld a, (_txt_col)
	inc a
	jr z, 1$
	ld a, #64
1$:	add a, c
	ld c, a
	ld hl, (_txt_addr)
	call _vdp_setwrt
	inc hl
	ld (_txt_addr), hl
	ld a, c
	out (0x98), a
	ret
.else
; void putc(u8 ch) - draws an 8x8 BIOS font character at txt_addr (SCREEN 5)
_putc::
	ld l, a
	ld h, #0
	add hl, hl
	add hl, hl
	add hl, hl
	ld bc, (0x0004)
	add hl, bc
	ex de, hl
	ld hl, (_txt_addr)
	ld b, #8
1$:	push bc
	call _vdp_setwrt
	ld a, (de)
	inc de
	ld c, a
	ld b, #4
2$:	xor a
	rl c
	jr nc, 3$
	or #0xF0
3$:	rl c
	jr nc, 4$
	or #0x0F
4$:	push hl
	ld hl, #_txt_col
	and (hl)
	pop hl
	out (0x98), a
	djnz 2$
	ld bc, #128
	add hl, bc
	pop bc
	djnz 1$
	ld hl, (_txt_addr)
	ld bc, #4
	add hl, bc
	ld (_txt_addr), hl
	ret

.endif

; u8 key_row(u8 row) - keyboard matrix row, 1 bits = pressed
_key_row::
	ld b, a
	di
	in a, (0xAA)
	and #0xF0
	or b
	out (0xAA), a
	in a, (0xA9)
	ei
	cpl
	ret

; void psg(u8 reg, u8 value)
_psg::
	di
	out (0xA0), a
	ld a, l
	out (0xA1), a
	ei
	ret

; ---------------------------------------------------------------------------
; Sprite list building (hot path, so not in C)
; ---------------------------------------------------------------------------
.ifeq TARGET-1
GROUND_Y = 168
.else
GROUND_Y = 184
.endif

; void spr(s16 wx) - adds a sprite whose left edge is at world x `wx`, using
; spr_top (screen line), spr_pat and spr_kind. Clips against the screen;
; -15..-1 uses the early clock bit (kind | 80h). Keeps IX.
_spr::
	ld de, (_camx)
	or a
	sbc hl, de
	ld a, (_spr_kind)
	ld c, a
	ld a, h
	or a
	jr z, 2$
	inc a
	ret nz
	ld a, l
	cp #0xF1
	ret c
	add a, #32
	ld l, a
	set 7, c
2$:	ld a, (_sat_n)
	cp #32
	ret nc
	ld e, a
	ld d, #0
	inc a
	ld (_sat_n), a
	push hl
	ld hl, #_want_kind
	add hl, de
	ld (hl), c
	ex de, hl
	add hl, hl
	add hl, hl
	ld de, #_sat
	add hl, de
	pop de
	ld a, (_spr_top)
	dec a
	ld (hl), a
	inc hl
	ld (hl), e
	inc hl
	ld a, (_spr_pat)
	ld (hl), a
.ifeq TARGET-1
	; sprite mode 1: one colour per sprite, early clock in bit 7
	inc hl
	push hl
	ld a, c
	and #31
	ld e, a
	ld d, #0
	ld hl, #_spr_col1
	add hl, de
	ld a, (hl)
	inc a
	jr nz, 4$
	ld a, c			; team colour
	rlca
	rlca
	rlca
	and #3
	ld e, a
	ld hl, #_team_col
	add hl, de
	ld a, (hl)
	inc a
4$:	dec a
	ld e, a
	ld a, c
	and #0x80
	or e
	pop hl
	ld (hl), a
.endif
	ret

; void sat_units(void) - Unit is 8 bytes: type, side, x (16 bit), ...
; Pattern = unit_pat[type] + 4 if facing left + 8 for the second step frame.
; With more than 8 sprites on the ground line the start index rotates every
; frame, so the ones the VDP drops flicker instead of vanishing.
_sat_units::
	ld a, #(GROUND_Y - 16)
	ld (_spr_top), a
	ld hl, #_units
	ld a, (_ground_sprites)
.ifeq TARGET-1
	jr 1$			; the order is rotated when the list is sent
.else
	cp #8
	jr c, 1$
	ld a, (_frame)		; rotate the draw order every other tick
	and #0x1E
	add a, a
	add a, a
	ld e, a
.endif
	ld d, #0
	add hl, de
1$:	ld b, #16
2$:	ld a, (hl)
	or a
	jr z, 5$
	push hl
	push bc
	ld e, a
	ld d, #0
	inc hl
	ld a, (hl)
	inc hl
	ld c, (hl)
	inc hl
	ld b, (hl)
	push bc
	ld b, a			; side
	ld a, c
	and #2
	add a, a
	add a, a
	ld c, a			; second animation frame on every other 2 px
	ld hl, #_unit_pat
	add hl, de
	ld a, b
	add a, a
	add a, a
	add a, (hl)
	add a, c
	ld (_spr_pat), a
	ld hl, #_unit_col
	add hl, de
	ld a, b
	rrca
	rrca
	rrca
	or (hl)
	ld (_spr_kind), a
	pop hl
	ld de, #-8
	add hl, de
	call _spr
	pop bc
	pop hl
5$:	ld de, #8
	add hl, de
	ld a, l
	cp #<(_units + 128)
	jr nz, 6$
	ld a, h
	cp #>(_units + 128)
	jr nz, 6$
	ld hl, #_units
6$:	djnz 2$
	ret

; void sat_proj(void) - Proj is 16 bytes: kind, side, x (1/16 px), y (1/16 px)
_sat_proj::
	ld hl, #_proj
	ld b, #14
1$:	ld a, (hl)
	or a
	jr z, 4$
	push hl
	push bc
	ld e, a
	ld d, #0
	inc hl
	ld c, (hl)
	inc hl
	push hl
	inc hl
	inc hl
	ld a, (hl)
	inc hl
	ld h, (hl)
	ld l, a
	add hl, hl
	add hl, hl
	add hl, hl
	add hl, hl		; H = altitude in px
	ld a, h
	cp #151
	jr nc, 2$
	ld a, #(GROUND_Y - 8)
	sub h
	ld (_spr_top), a
	ld hl, #_proj_pat
	add hl, de
	ld a, (hl)
	ld (_spr_pat), a
	ld hl, #_proj_col
	add hl, de
	ld a, c
	rrca
	rrca
	rrca
	or (hl)
	ld (_spr_kind), a
	pop hl
	ld a, (hl)
	inc hl
	ld h, (hl)
	ld l, a
	srl h
	rr l
	srl h
	rr l
	srl h
	rr l
	srl h
	rr l
	ld de, #-8
	add hl, de
	call _spr
	jr 3$
2$:	pop hl
3$:	pop bc
	pop hl
4$:	ld de, #16
	add hl, de
	djnz 1$
	ret

.ifne TARGET-1
; void slot_colour(u8 slot, u8 kind) - writes the 16 line colours of a sprite
; slot. kind = colour set (bits 0-4) | team (bits 5-6) | early clock (bit 7);
; 0FFh entries in spr_colors are replaced by the team colour.
_slot_colour::
	ld c, l
	ld l, a
	ld h, #0
	add hl, hl
	add hl, hl
	add hl, hl
	add hl, hl
	ld de, #0x7400
	add hl, de
	call _vdp_setwrt
	ld a, c
	rlca
	rlca
	rlca
	and #3
	ld e, a
	ld d, #0
	ld hl, #_team_col
	add hl, de
	ld d, (hl)
	ld a, c
	and #0x80
	ld e, a
	ld a, c
	and #31
	ld l, a
	ld h, #0
	add hl, hl
	add hl, hl
	add hl, hl
	add hl, hl
	ld bc, #_spr_colors
	add hl, bc
	ld b, #16
1$:	ld a, (hl)
	inc hl
	cp #0xFF
	jr nz, 2$
	ld a, d
2$:	or e
	out (0x98), a
	djnz 1$
	ret

.endif

; u8 joy_read(void) - joystick port 1: bit 0 up, 1 down, 2 left, 3 right,
; 4 button A, 5 button B (1 = pressed)
_joy_read::
	di
	ld a, #15
	out (0xA0), a
	in a, (0xA2)
	and #0xBF
	out (0xA1), a
	ld a, #14
	out (0xA0), a
	in a, (0xA2)
	ei
	cpl
	and #0x3F
	ret
