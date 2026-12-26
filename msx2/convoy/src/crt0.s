; ROM header and startup for a 32K MSX cartridge (4000h-BFFFh), SDCC/sdas.
	.module crt0
	.globl _main
	.globl hook

	.area _HEADER (ABS)
	.org 0x4000
	.db 0x41, 0x42
	.dw init
	.dw 0, 0, 0, 0, 0, 0
init:
	di
	ld sp, #0xF380
	; the BIOS only maps page 1 (4000h); map page 2 (8000h) to our slot too
	call 0x0138		; RSLREG
	rrca
	rrca
	and #3
	ld c, a
	ld b, #0
	ld hl, #0xFCC1		; EXPTBL
	add hl, bc
	ld a, (hl)
	and #0x80
	or c
	ld c, a
	inc hl
	inc hl
	inc hl
	inc hl			; SLTTBL
	ld a, (hl)
	and #0x0C
	or c
	ld h, #0x80
	call 0x0024		; ENASLT
	di
	ld hl, #0xC000		; clear 8K of RAM for C variables
	ld de, #0xC001
	ld bc, #0x1FFF
	ld (hl), #0
	ldir
	ld a, #0xC3		; JP hook at H.TIMI
	ld (0xFD9F), a
	ld hl, #hook
	ld (0xFDA0), hl
	ei
	call _main
1$:	jr 1$

	; area order for the linker
	.area _CODE
	.area _INITIALIZER
	.area _GSINIT
	.area _GSFINAL
	.area _DATA
	.area _INITIALIZED
	.area _BSS
	.area _HEAP
