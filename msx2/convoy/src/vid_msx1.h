/*
 * MSX1 video (TMS9918, SCREEN 2): a tile screen.
 *
 *   row 0       radar (32 tiles used as a 256x8 bitmap)
 *   rows 1-15   sky
 *   rows 16-17  hill tops
 *   rows 18-20  the structure strip: 96 tiles used as a 256x24 bitmap,
 *               numbered column by column so that one tile column is 24
 *               consecutive bytes of VRAM. Structures are stored shifted
 *               by 0/2/4/6 px and rewritten whenever the camera moves
 *               (the CPU does this, so it is kept as small as possible).
 *   row 21      ground (two tiles whose dashes are redrawn to scroll)
 *   rows 22-23  HUD
 *
 * Sprites have one colour each and only four show on a line, so the unit
 * order rotates every tick (lib.s). Tiles per pattern bank: 0-31 scenery,
 * 32-95 font, 96-159 highlighted font, 160-255 bitmap tiles.
 */
#define NT 0x1800
#define CT 0x2000
#define SAT 0x1B00
#define SPT 0x3800
#define STRIP_PAT (0x1000 + 160 * 8)
#define RADAR_PAT (160 * 8)
#define NO_SX 0x7FFF

static u8 rsh[8 * 32];		/* copy of the radar bitmap */

static void at(u8 col, u8 y)
{
	txt_addr = NT + ((u16)(y >> 3) << 5) + col;
}

static void hide_sprites(void)
{
	vdp_setwrt(SAT);
	VDP_DATA = HIDE_END;
	sat_n = 0;
	sat[0] = HIDE_END;
}

static void tile_colour(u16 bank, u8 first, u8 count, u8 colour)
{
	vdp_setwrt(CT + bank + ((u16)first << 3));
	vdp_fill(colour, (u16)count << 3);
}

static void video_init(void)
{
	static const u8 lane_col[8] = {0xF1, 0x91, 0x11, 0x31, 0x91, 0xF1, 0xE1, 0x71};
	static const u8 star[4] = {0x10, 0x02, 0x40, 0x08};
	const u8 *font = *(const u8 **)0x0004;
	u16 bank;
	u8 i, x, r;
	vdp_reg(0x02, 0);	/* SCREEN 2 */
	vdp_reg(0xA2, 1);	/* display off, VBlank IRQ, 16x16 sprites */
	vdp_reg(0x06, 2);	/* name table 1800h */
	vdp_reg(0xFF, 3);	/* colour table 2000h */
	vdp_reg(0x03, 4);	/* pattern table 0000h */
	vdp_reg(0x36, 5);	/* sprite attributes 1B00h */
	vdp_reg(0x07, 6);	/* sprite patterns 3800h */
	vdp_reg(0x01, 7);	/* black border */
	*(u8 *)0xF3DF = 0x02;
	*(u8 *)0xF3E0 = 0xE2;
	pal = (*(u8 *)0x002B & 0x80) ? 1 : 0;
	for (bank = 0; bank < 0x1800; bank += 0x800) {
		vdp_setwrt(bank);
		vdp_fill(0, 0x800);
		vdp_setwrt(bank + 32 * 8);
		vdp_write(font + 32 * 8, 512);
		vdp_setwrt(bank + 96 * 8);
		vdp_write(font + 32 * 8, 512);
		tile_colour(bank, 0, 32, 0xF1);		/* night sky: white on black */
		tile_colour(bank, 32, 64, 0xF1);
		tile_colour(bank, 96, 64, 0xB1);
		tile_colour(bank, 160, 96, 0xE4);	/* structures: grey on the hills' blue */
		for (i = 0; i < 4; i++) {		/* tiles 1-4: single stars */
			vdp_setwrt(bank + 8 + ((u16)i << 3) + 1 + i);
			VDP_DATA = star[i];
		}
	}
	tile_colour(0, 3, 2, 0x51);			/* two of the stars are blue */
	tile_colour(0x800, 3, 2, 0x51);
	vdp_setwrt(CT + RADAR_PAT);			/* radar: one colour per line */
	for (i = 0; i < 32; i++) vdp_write(lane_col, 8);

	/* bank 2, tiles 0-23: twelve columns of hill tops, two tiles high */
	tile_colour(0x1000, 0, 24, 0x41);		/* dark blue silhouette */
	rng_s = 0xACE1;
	{
		static u8 top[96];
		u8 v = 8;
		s8 drift;
		for (i = 0; i < 96; i += 2) {
			v += (rnd() % 5) - 2;
			if (v < 1) v = 1;
			if (v > 14) v = 14;
			top[i] = top[i + 1] = v;
		}
		drift = (s8)(top[94] - top[0]);
		for (i = 48; i < 96; i++) top[i] -= (s8)(((s16)drift * (i - 48)) / 48);
		vdp_setwrt(0x1000);
		for (i = 0; i < 12; i++)
			for (r = 0; r < 16; r++) {
				u8 b = 0;
				for (x = 0; x < 8; x++) b = (u8)(b << 1) | (r >= top[(u8)(i << 3) + x]);
				VDP_DATA = b;
			}
	}
	/* tiles 24-25: ground */
	tile_colour(0x1000, 24, 2, 0xA6);
	vdp_setwrt(0x1000 + 24 * 8);
	VDP_DATA = 0xFF;
	vdp_setwrt(0x1000 + 25 * 8);
	VDP_DATA = 0xFF;

	vdp_setwrt(SPT);
	vdp_write(spr_patterns, SPR_BYTES);
	hide_sprites();
	vdp_reg(0xE2, 1);	/* display on */
}

static void clear_screen(void)
{
	hide_sprites();
	vdp_setwrt(NT);
	vdp_fill(' ', 768);
}

static void draw_field(void)
{
	u8 row, c;
	vdp_setwrt(STRIP_PAT);		/* empty bitmaps */
	vdp_fill(0, 768);
	vdp_setwrt(RADAR_PAT);
	vdp_fill(0, 256);
	memset(rsh, 0, sizeof(rsh));
	rng_s = 0x3A71;
	vdp_setwrt(NT);
	for (c = 0; c < 32; c++) VDP_DATA = 160 + c;
	for (row = 1; row < 16; row++)
		for (c = 0; c < 32; c++) {
			u8 r = rnd();
			VDP_DATA = (row < 13 && r < 20) ? 1 + (r & 3) : 0;
		}
	for (row = 0; row < 2; row++)
		for (c = 0; c < 32; c++) VDP_DATA = (u8)((c % 12) << 1) + row;
	for (row = 0; row < 3; row++)
		for (c = 0; c < 32; c++) VDP_DATA = 160 + c * 3 + row;
	for (c = 0; c < 32; c++) VDP_DATA = 24 + (c & 1);
	vdp_fill(' ', 64);
}

/* Only four sprites show on a line. The ground units come last in the list
 * and are sent starting four further along every tick, so that with a crowd
 * each one is visible every second or third tick instead of blinking. */
static void flush_sprites(void)
{
	static u8 g, k;
	static u16 n0;
	vdp_setwrt(SAT);
	g = ground_sprites;
	n0 = (u16)(sat_n - g) << 2;
	if (g <= 4) {
		vdp_write(sat, ((u16)sat_n << 2) + 1);
		return;
	}
	k = (frame & 15) << 2;
	while (k >= g) k -= g;
	if (n0) vdp_write(sat, n0);
	vdp_write(sat + n0 + ((u16)k << 2), (u16)(g - k) << 2);
	if (k) vdp_write(sat + n0, (u16)k << 2);
	VDP_DATA = HIDE_END;
}

/* ---- structures in the strip ---------------------------------------------- */
static const u8 var_strip[N_VARIANT] = {
	B_BUNKER * 3 + 2, B_BUNKER * 3, B_BUNKER * 3 + 1, B_RUBBLE * 3 + 2,
	B_TURRET * 3, B_TURRET * 3 + 1, B_TURRET * 3 + 2,
	B_BASE * 3, B_BASE * 3 + 1, B_PAD * 3, B_PAD * 3 + 1,
};

static void strip_clear(s16 cell)
{
	if ((u16)cell > 31) return;
	vdp_setwrt(STRIP_PAT + (u16)cell * 24);
	vdp_fill(0, 24);
	vdp_setwrt(STRIP_PAT + CT + (u16)cell * 24);
	vdp_fill(0xE4, 24);
}

/* Redraws at most one structure per call. `drawn` = screen x it was drawn at
 * (of its graphics, which start 8 px right of the Sobj's left edge). Only
 * the structures near the screen are looked at; that list is rebuilt when
 * the camera enters another 64 px cell. */
static u8 cand[N_SOBJ], ncand, cand_lo;

static void blit_pump(void)
{
	static Sobj *s;
	static const Strip *sp;
	static const u8 *p, *q;
	static s16 sx, cell, oc, k;
	static u16 a, step;
	static u8 c, h, n, lo;
	if (!blit_left) return;
	lo = (u8)((camx - 64) >> 6);
	if (lo != cand_lo) {
		cand_lo = lo;
		ncand = 0;
		for (c = 0, s = sobj; c < N_SOBJ; c++, s++)
			if (s->drawn != NO_SX || (u8)(s->cell - lo) <= 5) cand[ncand++] = c;
		blit_next = 0;
	}
	if (blit_left > ncand) blit_left = ncand;
	while (blit_left) {
		blit_left--;
		s = &sobj[cand[blit_next]];
		if (++blit_next >= ncand) blit_next = 0;
		sp = &strips[var_strip[s->var]];
		n = sp->ncol;
		sx = s->x + 8 - camx;
		if (sx <= -(s16)(n << 3) || sx >= 256) {	/* off screen */
			if (s->drawn != NO_SX) {
				oc = s->drawn >> 3;
				for (c = 0; c < n; c++) strip_clear(oc + c);
				s->drawn = NO_SX;
			}
			continue;
		}
		if (s->drawn == sx && !s->dirty) continue;
		cell = sx >> 3;
		if (s->drawn != NO_SX) {		/* columns it no longer covers */
			oc = s->drawn >> 3;
			if (oc != cell)
				for (c = 0; c < n; c++) {
					k = oc + c;
					if (k < cell || k >= cell + n) strip_clear(k);
				}
		}
		h = sp->h;
		step = (u16)n * h;
		p = strip_bytes + sp->pat;
		q = strip_bytes + sp->col;
		for (c = ((u8)sx & 7) >> 1; c; c--) { p += step; q += step; }
		a = STRIP_PAT + cell * 24 + 24 - h;
		for (c = n; c; c--, cell++, p += h, q += h, a += 24) {
			if ((u16)cell > 31) continue;
			vdp_setwrt(a);
			vdp_write(p, h);
			vdp_setwrt(a + CT);
			vdp_write(q, h);
		}
		s->drawn = sx;
		s->dirty = 0;
		return;
	}
}

static void cam_snap(void)
{
	u8 i;
	vdp_setwrt(STRIP_PAT);
	vdp_fill(0, 768);
	vdp_setwrt(STRIP_PAT + CT);
	vdp_fill(0xE4, 768);
	for (i = 0; i < N_SOBJ; i++) { sobj[i].drawn = NO_SX; sobj[i].dirty = 1; }
	blit_left = N_SOBJ;
	cand_lo = 0xFF;
}

/* the ground scrolls by redrawing the dashes of its two tiles */
static void cam_moved(void)
{
	u8 n = (u8)camx & 15;
	u16 w = 0xF000;
	blit_left = N_SOBJ;
	w = (w << n) | (w >> (16 - n));
	vdp_setwrt(0x1000 + 24 * 8 + 3);
	VDP_DATA = (u8)(w >> 8);
	VDP_DATA = (u8)(w >> 8);
	vdp_setwrt(0x1000 + 25 * 8 + 3);
	VDP_DATA = (u8)w;
	VDP_DATA = (u8)w;
}

/* ---- radar: one bitmap line per kind of dot -------------------------------- */
static void rset(u16 code, u8 on)
{
	u8 lane = (u8)(code >> 8), c = (u8)code;
	u8 b = c >> 2, m = 0xC0 >> ((c & 3) << 1);
	u8 *sh = &rsh[((u16)lane << 5) + b];
	if (on) *sh |= m; else *sh &= ~m;
	vdp_setwrt(RADAR_PAT + ((u16)b << 3) + lane);
	VDP_DATA = *sh;
}

static void rdot(s16 x, u8 row, u8 col)
{
	u16 code;
	u8 lane = row < 5 ? (col == 15 ? 0 : 1) : col == 3 ? 3 : col == 9 ? 4 : col == 15 ? 5 : 6;
	code = ((u16)lane << 8) | (u8)(x >> 4);
	rset(code, 1);
	*rp++ = code;
}

static void rerase(u16 code)
{
	rset(code, 0);
}

static void radar_window(u8 col)
{
	u8 k, b, sh, v;
	if (radar_cam != 0xFF) {
		b = radar_cam >> 2;
		for (k = 0; k < 5 && b < 32; k++, b++) {
			vdp_setwrt(RADAR_PAT + ((u16)b << 3) + 7);
			VDP_DATA = 0;
		}
	}
	radar_cam = col;
	b = col >> 2;
	sh = (col & 3) << 1;
	for (k = 0; k < 5 && b < 32; k++, b++) {
		v = k == 0 ? 0xFF >> sh : k == 4 ? (u8)~(0xFF >> sh) : 0xFF;
		vdp_setwrt(RADAR_PAT + ((u16)b << 3) + 7);
		VDP_DATA = v;
	}
}

static void msg_box(const char *line, u8 col)
{
	u8 r;
	for (r = 11; r < 15; r++) {
		vdp_setwrt(NT + ((u16)r << 5) + 6);
		vdp_fill(' ', 20);
	}
	txt_col = col;
	at(8, 96);
	print(line);
	txt_col = 0xFF;
	at(11, 104);
	print("PRESS SPACE");
}

static void shake_set(u8 v)
{
	(void)v;
}
