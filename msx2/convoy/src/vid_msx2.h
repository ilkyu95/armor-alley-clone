/*
 * MSX2 video (V9938, SCREEN 5): fixed background, everything mobile is a
 * sprite, structures are block-copied from a stash on page 1 whenever the
 * camera moves.
 */
#define SAT 0x7600
#define SCT 0x7400
#define SPT 0x7800

static const u8 palette[32] = {
	0x00, 0x00,	/* 0 black */
	0x03, 0x01,	/* 1 sky top */
	0x15, 0x02,	/* 2 sky middle */
	0x36, 0x04,	/* 3 sky low */
	0x22, 0x03,	/* 4 hills (background of every structure) */
	0x31, 0x02,	/* 5 ground */
	0x52, 0x04,	/* 6-9 ground dashes, cycled to fake scrolling */
	0x31, 0x02,
	0x31, 0x02,
	0x31, 0x02,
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

static void fill(u8 x, u8 y, u16 w, u8 h, u8 col)
{
	cmd[4] = x; cmd[5] = 0;
	cmd[6] = y; cmd[7] = 0;
	cmd[8] = (u8)w; cmd[9] = (u8)(w >> 8);
	cmd[10] = h; cmd[11] = 0;
	cmd[12] = (col << 4) | col;
	cmd[13] = 0;
	cmd[14] = 0xC0;		/* HMMV */
	vdp_cmd(cmd);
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
	vdp_reg(0x1F, 2);
	vdp_reg(0xEF, 5);	/* SAT 7600h */
	vdp_reg(0x00, 11);
	vdp_reg(0x0F, 6);	/* sprite patterns 7800h */
	vdp_reg(0x00, 7);
	vdp_reg(0x08, 8);
	pal = (*(u8 *)0x002B & 0x80) ? 1 : 0;	/* BIOS: bit 7 set = 50 Hz machine */
	v = pal ? 0x82 : 0x80;		/* 212 lines */
	*(u8 *)0xFFE8 = v;
	vdp_reg(v, 9);
	vdp_reg(0x00, 14);
	vdp_reg(0x00, 15);
	vdp_reg(0x00, 23);
	*(u8 *)0xF3DF = 0x06;
	*(u8 *)0xF3E0 = 0x62;
	vdp_pal16(0, palette);
	vdp_setwrt(SPT);
	vdp_write(spr_patterns, SPR_BYTES);
	hide_sprites();
	for (v = 0; v < 32; v++) slot_kind[v] = 0xFF;

	/* structure graphics go to page 1, one copy per team colour */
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
				if (!(d & 0x0F)) d |= t;
				VDP_DATA = d;
			}
		}
	}
	vdp_reg(0x62, 1);	/* display on */
}

static void draw_field(void)
{
	static const u8 dash[4] = {0x66, 0x77, 0x88, 0x99};
	u8 i, x, top;
	fill(0, 0, 256, 24, 0);
	fill(0, 24, 256, 72, 1);
	fill(0, 96, 256, 40, 2);
	fill(0, 136, 256, 48, 3);
	rng_s = 0xACE1;
	top = 150;
	x = 0;
	do {			/* far hills: random walk, 4 px columns */
		top += (rnd() & 7) - 4;
		if (top < 142) top = 142;
		if (top > 158) top = 158;
		fill(x, top, 4, GROUND_Y - top, 4);
		x += 4;
	} while (x);
	fill(0, GROUND_Y, 256, 28, 5);
	vdp_wait();
	for (i = 0; i < 40; i++) {	/* stars */
		u8 sx = rnd(), sy = 26 + (rnd() & 63) + (rnd() & 31);
		vdp_setwrt(((u16)sy << 7) + (sx >> 1));
		VDP_DATA = 0xF0 | (sy < 96 ? 1 : 2);
	}
	for (i = 0; i < 6; i++) {	/* dashed ground rows */
		static const u8 rows[6] = {188, 189, 196, 197, 204, 205};
		vdp_setwrt((u16)rows[i] << 7);
		for (x = 0; x < 32; x++) vdp_write(dash, 4);
	}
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

/* ---- structures in the bitmap -------------------------------------------- */
/* Issues at most one block copy (page 1 -> page 0) per call, never waits. */
static void blit_pump(void)
{
	static Sobj *s;
	static const Stash *st;
	static s16 sx, w;
	static u8 srcx, h, lo;
	if (!blit_left || vdp_busy()) return;
	lo = (u8)((camx - 48) >> 6);
	while (blit_left) {
		blit_left--;
		s = &sobj[blit_next];
		if (++blit_next == N_SOBJ) blit_next = 0;
		if ((u8)(s->cell - lo) > 5) { s->drawn = -1; continue; }	/* far away */
		sx = s->x - camx;
		w = s->w;
		if (sx >= 256 || sx + w <= 0) { s->drawn = -1; continue; }
		if (s->drawn == camx && !s->dirty) continue;
		s->drawn = camx;
		s->dirty = 0;
		st = &stash[s->var];
		h = blks[st->blk].h;
		srcx = st->sx;
		if (sx < 0) { srcx -= (u8)sx; w += sx; sx = 0; }
		if (sx + w > 256) w = 256 - sx;
		cmd[0] = srcx; cmd[1] = 0;
		cmd[2] = st->sy; cmd[3] = 1;	/* page 1 */
		cmd[4] = (u8)sx; cmd[5] = 0;
		cmd[6] = GROUND_Y - h; cmd[7] = 0;
		cmd[8] = (u8)w; cmd[9] = (u8)(w >> 8);
		cmd[10] = h; cmd[11] = 0;
		cmd[12] = 0; cmd[13] = 0;
		cmd[14] = 0xD0;		/* HMMM */
		vdp_cmd(cmd);
		return;
	}
}

static void redraw_structs(void)
{
	u8 i;
	fill(0, 160, 256, 24, 4);
	for (i = 0; i < N_SOBJ; i++) sobj[i].dirty = 1;
	blit_left = N_SOBJ;
}

/* underlines the part of the radar that is on screen (16 of 128 columns) */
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

static void cam_snap(void)
{
	redraw_structs();
}

/* the ground dashes "scroll" by cycling four palette entries */
static void cam_moved(void)
{
	u8 ph;
	blit_left = N_SOBJ;
	ph = (u8)(camx >> 1) & 3;
	if (ph != pal_phase) {
		static u8 pal[8];
		u8 e;
		pal_phase = ph;
		for (e = 0; e < 4; e++) {
			u8 lit = ((e + ph) & 3) == 0;
			pal[(u8)(e << 1)] = lit ? 0x52 : 0x31;
			pal[(u8)(e << 1) + 1] = lit ? 0x04 : 0x02;
		}
		vdp_pal4(6, pal);
	}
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

static void clear_screen(void)
{
	hide_sprites();
	fill(0, 0, 256, 212, 0);
	vdp_wait();
}

static void msg_box(const char *line, u8 col)
{
	fill(48, 88, 160, 32, 0);
	vdp_wait();
	txt_col = col;
	at(9, 96);
	print(line);
	txt_col = 0xFF;
	at(11, 108);
	print("PRESS SPACE");
}

static void shake_set(u8 v)
{
	vdp_reg(v, 18);
}
