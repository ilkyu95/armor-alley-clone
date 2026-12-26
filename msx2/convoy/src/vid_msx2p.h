/*
 * MSX2+ video (V9958, SCREEN 5 with hardware horizontal scroll).
 *
 * Pages 2 and 3 form a 512 px wide ring that the VDP scrolls by single
 * pixels (R#26/R#27, two-page mode). The landscape repeats every 512 px, so
 * it is drawn once and never touched again; only the structures are pasted
 * into the ring when they come near the screen and removed when they leave.
 * The HUD sits above a line interrupt that switches the scroll on (lib.s).
 * Page 0 keeps a clean copy of the ring's structure band, page 1 the
 * structure graphics; the sprite tables are at 17400h.
 */
#define SAT 0x7600	/* + 10000h, see vram_hi */
#define SPT 0x7800
#define SPLIT_LINE 24	/* HUD above, 4 black lines, playfield from line 28 */

static const u8 palette[32] = {
	0x00, 0x00,	/* 0 black, transparent in the structure graphics */
	0x02, 0x00,	/* 1 sky top */
	0x13, 0x01,	/* 2 */
	0x25, 0x02,	/* 3 */
	0x22, 0x03,	/* 4 near hills */
	0x31, 0x02,	/* 5 ground */
	0x45, 0x03,	/* 6 sky low */
	0x64, 0x04,	/* 7 horizon glow */
	0x13, 0x02,	/* 8 far mountains */
	0x52, 0x04,	/* 9 ground detail */
	0x22, 0x06,	/* 10 left team (player) */
	0x71, 0x02,	/* 11 right team (CPU) */
	0x55, 0x05,	/* 12 light grey */
	0x71, 0x06,	/* 13 yellow */
	0x33, 0x03,	/* 14 dark grey */
	0x77, 0x07,	/* 15 white */
};

static void at(u8 col, u8 y)
{
	txt_addr = ((u16)y << 7) + ((u16)col << 2);
}

/* fill on a display page: y 0..211, page 2 or 3 */
static void pfill(u8 x, u8 y, u16 w, u8 h, u8 col, u8 page)
{
	cmd[4] = x; cmd[5] = 0;
	cmd[6] = y; cmd[7] = page;
	cmd[8] = (u8)w; cmd[9] = (u8)(w >> 8);
	cmd[10] = h; cmd[11] = 0;
	cmd[12] = (col << 4) | col;
	cmd[13] = 0;
	cmd[14] = 0xC0;		/* HMMV */
	vdp_cmd(cmd);
}

/* fill in ring coordinates (0..511), may cross the page seam */
static void rfill(u16 rx, u8 y, u16 w, u8 h, u8 col)
{
	u16 w0;
	rx &= 511;
	w0 = 256 - (rx & 255);
	if (w0 > w) w0 = w;
	pfill((u8)rx, y, w0, h, col, 2 + (u8)(rx >> 8));
	if (w0 < w) {
		rx = (rx + w0) & 511;
		pfill((u8)rx, y, w - w0, h, col, 2 + (u8)(rx >> 8));
	}
}

static void scroll_set(u8 r25, u16 pos)
{
	u8 hi = (u8)((pos + 7) >> 3) & 63, lo = (u8)(0 - (u8)pos) & 7;
	__asm__("di");
	scr[0] = r25;
	scr[1] = hi;
	scr[2] = lo;
	__asm__("ei");
}

static void hide_sprites(void)
{
	vdp_setwrt(SAT);
	VDP_DATA = HIDE_END;
	sat_n = 0;
	sat[0] = HIDE_END;
}

static void video_init(void)
{
	u8 v, y, x;
	vdp_reg(0x06, 0);	/* SCREEN 5 */
	vdp_reg(0x22, 1);	/* display off, VBlank IRQ, 16x16 sprites */
	vdp_reg(0x7F, 2);	/* pages 2 + 3 */
	vdp_reg(0xEF, 5);	/* SAT 17600h */
	vdp_reg(0x02, 11);
	vdp_reg(0x2F, 6);	/* sprite patterns 17800h */
	vdp_reg(0x00, 7);
	vdp_reg(0x08, 8);
	pal = (*(u8 *)0x002B & 0x80) ? 1 : 0;	/* BIOS: bit 7 set = 50 Hz machine */
	v = pal ? 0x82 : 0x80;		/* 212 lines */
	*(u8 *)0xFFE8 = v;
	vdp_reg(v, 9);
	vdp_reg(0x00, 15);
	vdp_reg(0x00, 23);
	vdp_reg(0x01, 25);	/* two-page scroll */
	vdp_reg(0x00, 26);
	vdp_reg(0x00, 27);
	*(u8 *)0xF3DF = 0x16;
	*(u8 *)0xF3E0 = 0x62;
	vdp_pal16(0, palette);

	/* structure graphics go to page 1, one copy per team colour; the
	 * hill colour around them becomes transparent (0) */
	vram_hi = 0;
	for (v = 0; v < N_VARIANT; v++) {
		const Stash *s = &stash[v];
		const Blk *b = &blks[s->blk];
		const u8 *p = blk_data + b->offset;
		u8 t = s->team, thi = t << 4;
		for (y = 0; y < b->h; y++) {
			vdp_setwrt(0x8000 + ((u16)(s->sy + y) << 7) + (s->sx >> 1));
			for (x = b->wbytes; x; x--) {
				u8 d = *p++;
				if (!(d & 0xF0)) d |= thi;
				else if ((d & 0xF0) == 0x40) d &= 0x0F;
				if (!(d & 0x0F)) d |= t;
				else if ((d & 0x0F) == 0x04) d &= 0xF0;
				VDP_DATA = d;
			}
		}
	}
	vram_hi = 4;		/* from here on all VRAM access is to pages 2-3 */
	vdp_setwrt(SPT);
	vdp_write(spr_patterns, SPR_BYTES);
	hide_sprites();
	for (v = 0; v < 32; v++) slot_kind[v] = 0xFF;

	/* line interrupt below the HUD */
	scroll_set(1, 0);
	__asm__("di");
	*(u8 *)0xFD9A = 0xC3;	/* H.KEYI: JP keyi */
	*(u16 *)0xFD9B = (u16)keyi;
	__asm__("ei");
	vdp_reg(SPLIT_LINE, 19);
	vdp_reg(0x16, 0);	/* SCREEN 5 + line interrupt */
	vdp_reg(0x62, 1);	/* display on */
}

static void clear_screen(void)
{
	hide_sprites();
	scroll_set(1, 0);
	pfill(0, 0, 256, 212, 0, 2);
	vdp_wait();
}

/* title logo: BIOS font at double size, shaded from top to bottom */
static void logo(u8 x, u8 y, const char *s)
{
	static const u8 shade[8] = {15, 15, 15, 13, 13, 13, 9, 9};
	const u8 *font = *(const u8 **)0x0004;
	u8 r, c, bits;
	for (; *s; s++, x += 16) {
		const u8 *g = font + ((u16)*s << 3);
		for (r = 0; r < 8; r++)
			for (c = 0, bits = g[r]; bits; c += 2, bits <<= 1)
				if (bits & 0x80) pfill(x + c, y + (u8)(r << 1), 2, 2, shade[r], 2);
	}
	vdp_wait();
}

/* a random walk over 128 columns that ends where it started */
static u8 ridge[128];
static void make_ridge(u8 lo, u8 hi, u8 step)
{
	u8 i, v = (u8)((lo + hi) >> 1);
	s8 drift;
	for (i = 0; i < 128; i++) {
		v += (rnd() % (step * 2 + 1)) - step;
		if (v < lo) v = lo;
		if (v > hi) v = hi;
		ridge[i] = v;
	}
	drift = (s8)(ridge[127] - ridge[0]);
	for (i = 64; i < 128; i++)	/* bend the second half back to the start */
		ridge[i] -= (s8)(((s16)drift * (i - 64)) >> 6);
}

static void draw_ridge(u8 col)
{
	u8 i;
	for (i = 0; i < 128; i++)
		pfill((u8)(i << 2), ridge[i], 4, GROUND_Y - ridge[i], col, 2 + (i >> 6));
}

static void dither(u8 y, u8 a, u8 b)
{
	u8 pg, i;
	for (pg = 0; pg < 2; pg++)
		for (i = 0; i < 4; i++) {
			vdp_setwrt((pg ? 0x8000 : 0) + ((u16)(y + i) << 7));
			vdp_fill((i & 1) ? (a << 4) | b : (b << 4) | a, 128);
		}
}

static void draw_field(void)
{
	static const u8 band[5][3] = {	/* first line, height, colour */
		{28, 48, 1}, {80, 36, 2}, {120, 24, 3}, {148, 16, 6}, {168, 16, 7},
	};
	static const u8 rows[6] = {188, 189, 197, 198, 205, 206};
	u8 i, pg, x;
	scroll_set(1, 0);
	for (pg = 2; pg < 4; pg++) {
		pfill(0, 0, 256, 28, 0, pg);
		for (i = 0; i < 5; i++)
			pfill(0, band[i][0], 256, band[i][1], band[i][2], pg);
		pfill(0, GROUND_Y, 256, 28, 5, pg);
		pfill(0, GROUND_Y, 256, 1, 9, pg);
	}
	vdp_wait();
	dither(76, 1, 2);
	dither(116, 2, 3);
	dither(144, 3, 6);
	dither(164, 6, 7);
	rng_s = 0xACE1;
	for (i = 0; i < 90; i++) {	/* stars */
		u8 sx = rnd(), sy = 30 + (rnd() & 63) + (rnd() & 15), c = sy < 76 ? 1 : 2;
		if (sy >= 76 && sy < 80) continue;
		vdp_setwrt(((i & 1) ? 0x8000 : 0) + ((u16)sy << 7) + (sx >> 1));
		VDP_DATA = ((rnd() & 3) ? 0xC0 : 0xF0) | c;
	}
	make_ridge(128, 160, 3);
	draw_ridge(8);
	make_ridge(158, 174, 2);
	draw_ridge(4);
	vdp_wait();
	for (i = 0; i < 6; i++) {	/* ground texture: dashes, staggered per row pair */
		for (pg = 0; pg < 2; pg++) {
			vdp_setwrt((pg ? 0x8000 : 0) + ((u16)rows[i] << 7));
			for (x = 0; x < 128; x++)
				VDP_DATA = (((x + (i >> 1) * 3) & 7) < 2) ? 0x99 : 0x55;
		}
	}
	/* clean copy of the band the structures are pasted into */
	for (pg = 0; pg < 2; pg++) {
		cmd[0] = 0; cmd[1] = 0;
		cmd[2] = 160; cmd[3] = 2 + pg;
		cmd[4] = 0; cmd[5] = 0;
		cmd[6] = pg ? 24 : 0; cmd[7] = 0;
		cmd[8] = 0; cmd[9] = 1;
		cmd[10] = 24; cmd[11] = 0;
		cmd[12] = 0; cmd[13] = 0;
		cmd[14] = 0xD0;		/* HMMM */
		vdp_cmd(cmd);
	}
	vdp_wait();
}

/* ---- sprites ------------------------------------------------------------ */
static void flush_sprites(void)
{
	static u8 i, k;
	vdp_setwrt(SAT);
	vdp_write(sat, ((u16)sat_n << 2) + 1);
	for (i = 0; i < sat_n; i++) {	/* line colours of slots whose sprite changed */
		k = want_kind[i];
		if (slot_kind[i] != k) {
			slot_kind[i] = k;
			slot_colour(i, k);
		}
	}
}

/* ---- structures in the ring ----------------------------------------------- */
static void ring_part(u8 restore, const Stash *st, u16 rx, u8 w, u8 off, u8 h)
{
	u8 page = (u8)(rx >> 8) & 1;
	if (restore) {
		cmd[0] = (u8)rx; cmd[1] = 0;
		cmd[2] = (page ? 48 : 24) - h; cmd[3] = 0;
		cmd[14] = 0xD0;		/* HMMM from the clean copy */
	} else {
		cmd[0] = st->sx + off; cmd[1] = 0;
		cmd[2] = st->sy; cmd[3] = 1;
		cmd[14] = 0x98;		/* LMMM, colour 0 transparent */
	}
	cmd[4] = (u8)rx; cmd[5] = 0;
	cmd[6] = GROUND_Y - h; cmd[7] = 2 + page;
	cmd[8] = w; cmd[9] = 0;
	cmd[10] = h; cmd[11] = 0;
	cmd[12] = 0; cmd[13] = 0;
	vdp_cmd(cmd);
}

static void ring_op(u8 restore, Sobj *s, u8 var)
{
	const Stash *st = &stash[var];
	u8 h = restore ? 24 : blks[st->blk].h;
	u16 rx = (u16)s->x & 511;
	u16 w0 = 256 - (rx & 255);
	if (w0 > s->w) w0 = s->w;
	ring_part(restore, st, rx, (u8)w0, 0, h);
	if (w0 < s->w) ring_part(restore, st, (rx + w0) & 511, s->w - (u8)w0, (u8)w0, h);
}

/* Pastes or removes at most one structure per call; does not wait unless
 * the structure straddles the page seam. `drawn` = variant in the ring. */
static void blit_pump(void)
{
	static Sobj *s, *paste;
	static s16 sx, want;
	static u8 i, lo;
	if (!blit_left || vdp_busy()) return;
	lo = (u8)((camx - 192) >> 6);
	/* Removing comes first: a structure 512 px away uses the same part of
	 * the ring, and removing it later would wipe out the new one. */
	paste = 0;
	for (i = N_SOBJ, s = sobj; i; i--, s++) {
		if (s->drawn < 0 && (u8)(s->cell - lo) > 9) continue;	/* far away */
		sx = s->x - camx;
		want = (sx > -112 && sx < 336) ? s->var : -1;
		if (s->drawn == want) continue;
		if (s->drawn >= 0) {
			ring_op(1, s, 0);
			s->drawn = -1;
			return;
		}
		paste = s;
	}
	if (paste) {
		ring_op(0, paste, paste->var);
		paste->drawn = paste->var;
		return;
	}
	blit_left = 0;
}

static void radar_window(u8 col)
{
	if (radar_cam != 0xFF) {
		vdp_setwrt(7 * 128 + radar_cam);
		vdp_fill(0, 16);
	}
	radar_cam = col;
	vdp_setwrt(7 * 128 + col);
	vdp_fill(0xCC, 16);
}

static void cam_moved(void)
{
	blit_left = N_SOBJ;
	scroll_set(3, (u16)camx & 511);
}

/* camera cut: bring the ring up to date before showing it */
static void cam_snap(void)
{
	blit_left = N_SOBJ;
	while (blit_left) {
		vdp_wait();
		blit_pump();
	}
	cam_moved();
}

static void rdot(s16 x, u8 row, u8 col)
{
	u16 a = ((u16)row << 7) + (x >> 4);
	vdp_dot2((col << 4) | col, a);
	*rp++ = a;
}

static void rerase(u16 a)
{
	vdp_dot2(0, a);
}

/* the message box is drawn into the ring where the screen currently is */
static void ring_print(u16 rx, u8 y, const char *s)
{
	while (*s) {
		rx &= 511;
		txt_addr = ((rx & 256) ? 0x8000 : 0) + ((u16)y << 7) + ((rx & 255) >> 1);
		putc(*s++);
		rx += 8;
	}
}

static void msg_box(const char *line, u8 col)
{
	u16 rx = ((u16)camx + 48) & 0x1F8;
	rfill(rx, 88, 160, 32, 0);
	vdp_wait();
	txt_col = col;
	ring_print(rx + 16, 96, line);
	txt_col = 0xFF;
	ring_print(rx + 32, 108, "PRESS SPACE");
}

static void shake_set(u8 v)
{
	vdp_reg(v, 18);
}
