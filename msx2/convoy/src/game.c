/*
 * IRON CONVOY - MSX2 port of the web game in this repository.
 *
 * Same rules as the TypeScript version (src/ at the repository root), scaled
 * to the MSX2: the battlefield is 2048 px wide (8 screens), altitude 0..140 px,
 * logic runs at 30 Hz (one tick per two VBlanks). Distances and speeds below are the web
 * constants multiplied by 0.256 horizontally and 1/3 vertically.
 */
#include "hw.h"
#include <string.h>
#include "gfx.h"
#include "music.h"

#define LEFT 0
#define RIGHT 1
#define NEUTRAL 2

#define WORLD_W 2048
#define GROUND_Y 184
#define MAX_ALT 140
#define CAM_MAX (WORLD_W - 256)

#define MAX_UNITS 16
#define SIDE_CAP 8		/* ground units (incl. queued) per side */
#define MAX_PROJ 14
#define MAX_EXPL 4
#define N_BUNKER 4
#define N_TURRET 4
#define BALLOON_ALT 78
#define TURRET_HP 18

#define SAT 0x7600
#define SCT 0x7400
#define SPT 0x7800
#define HIDE_END 216

enum { U_NONE, U_TANK, U_LAUNCHER, U_VAN, U_INF, U_ENG };
enum { K_NONE, K_BULLET, K_SHELL, K_BOMB, K_MISSILE, K_PARA };
enum { GO_ADVANCE, GO_STOP, GO_BACK };
enum { HIT_ALL, HIT_FIRST, HIT_TEST };

typedef struct {
	u8 type, side;
	s16 x;
	s8 hp;
	u8 mv;			/* ticks until the next 1 px step */
	u8 cool;		/* think ticks until it may fire again */
	u8 go;
} Unit;

typedef struct {
	u8 kind, side;
	u16 x;			/* 1/16 px */
	s16 y;			/* altitude, 1/16 px */
	s8 vx, vy;		/* 1/8 px per tick */
	u8 life;		/* ticks */
	u8 dmg;
	u8 tgt;			/* missile target: unit index, or 16 + heli index */
	u8 pad[5];
} Proj;

typedef struct {
	u8 dead, landed;
	s8 facing;
	u16 x;
	u8 xf;
	s16 vx;			/* 8.8 px per tick */
	u8 alt, af;
	s16 vy;
	s8 hp;
	u8 fuel, fuelt;
	u8 ammo, bombs, missiles, men;
	u8 guncd, bombcd, supt;
	u16 respawn;
	/* control intents, set by the player input or the AI pilot */
	s16 dvx, dvy;
	u8 fire, bomb, reqmis, reqpara;
} Heli;

typedef struct { u8 side, dead; s8 hp; u8 pad; } Bunker;
typedef struct { u8 side, dead; s8 hp; u8 pad; } Turret;
typedef struct { u8 dead, contact; s8 hp; u8 respawn; } Balloon;
typedef struct { s16 x; u8 alt, t; } Expl;
typedef struct { u8 type, pad; u16 time; } Order;

/* a structure drawn into the bitmap from the page 1 stash */
typedef struct { s16 x; u8 w, var, dirty, cell; s16 drawn; } Sobj;	/* x = left edge */
enum { V_BUNKER_N, V_BUNKER_L, V_BUNKER_R, V_RUBBLE, V_TURRET_L, V_TURRET_R,
       V_TURRET_OFF, V_BASE_L, V_BASE_R, V_PAD_L, V_PAD_R, N_VARIANT };
typedef struct { u8 blk, team, sx, sy; } Stash;
#define N_SOBJ 12

/* ---- constants ---------------------------------------------------------- */
static const Stash stash[N_VARIANT] = {
	{B_BUNKER, 12, 0, 0}, {B_BUNKER, 10, 48, 0}, {B_BUNKER, 11, 96, 0},
	{B_RUBBLE, 4, 144, 0}, {B_TURRET, 10, 192, 0}, {B_TURRET, 11, 224, 0},
	{B_TURRET, 14, 192, 16}, {B_BASE, 10, 0, 16}, {B_BASE, 11, 48, 16},
	{B_PAD, 10, 96, 16}, {B_PAD, 11, 144, 16},
};

static const u8 price[6] = {0, 4, 3, 2, 5, 2};
static const u16 build_time[6] = {0, 150, 120, 90, 105, 48};	/* ticks */
static const s8 unit_hp[6] = {0, 28, 12, 16, 6, 2};
static const u8 unit_mv[6] = {0, 4, 3, 3, 6, 6};		/* ticks per pixel */
const u8 unit_pat[6] = {0, P_TANK, P_LAUNCHER, P_VAN, P_INF, P_ENG};
const u8 unit_col[6] = {0, C_TANK, C_LAUNCHER, C_VAN, C_INF, C_ENG};
const u8 proj_pat[6] = {0, P_BULLET, P_SHELL, P_BOMB, P_MISSILE, P_PARA};
const u8 proj_col[6] = {0, C_BULLET, C_SHELL, C_BOMB, C_MISSILE, C_PARA};
static const char unit_key[6] = {' ', 'T', 'M', 'V', 'I', 'E'};

static const s16 base_x[2] = {32, 2016};
static const s16 pad_x[2] = {96, 1952};
static const s16 spawn_x[2] = {56, 1992};
static const s16 bunker_x[N_BUNKER] = {614, 922, 1126, 1434};
static const s16 turret_x[N_TURRET] = {306, 872, 1176, 1742};
static const u8 turret_side0[N_TURRET] = {LEFT, NEUTRAL, NEUTRAL, RIGHT};
const u8 team_col[4] = {10, 11, 12, 12};

/* difficulty: easy, normal, hard */
static const u8 d_fund[3] = {68, 48, 36};	/* enemy frames per +1 fund */
static const u16 d_cmd_min[3] = {120, 75, 54};
static const u8 d_cmd_span[3] = {75, 60, 42};
static const u8 d_react[3] = {33, 18, 9};
static const u8 d_acc[3] = {115, 179, 235};
static const u16 d_miscd[3] = {390, 240, 150};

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

/* ---- state -------------------------------------------------------------- */
u8 frame;		/* non-static: used by lib.s */
static u16 gtime;
static u16 rng_s;
static u8 difficulty;
static u8 status;		/* 0 playing, 1 player wins, 2 CPU wins */
static u8 paused;

Unit units[MAX_UNITS];
Proj proj[MAX_PROJ];
static Heli heli[2];
static Bunker bunkers[N_BUNKER];
static Turret turrets[N_TURRET];
static Balloon balloons[N_BUNKER];
static Expl expl[MAX_EXPL];
static Sobj sobj[N_SOBJ];

static u8 funds[2], fundt[2], fundint[2];
static Order queue[2][4];
static u8 qlen[2];

static s16 camf;
static u8 pal_phase;
static u8 structs_changed;
static u8 blit_next, blit_left;
static u8 occ[2][33];	/* 64 px cells holding ground targets of a side */
static s16 ps_tx;
static u8 cmd[15];

static u8 slot_kind[32];
u8 ground_sprites;

static u8 keys_now[6], keys_old[6];	/* rows 8, 5, 4, 3, 6, 7 */

static u16 cmd_timer;
enum { PS_PATROL, PS_RESUPPLY, PS_STRIKE, PS_DOGFIGHT };
static u8 ps_state, ps_timer, ps_target;
static u16 ps_miscd;

static u8 hud_shown[8];
static u8 hud_qdirty;
static u8 msg_t;
static u16 rprev[3][12];	/* radar dots drawn by each of the three passes */
static u8 rcnt[3];
static u16 *rp;

static const u8 *cur_bass, *cur_melody;
static u8 cur_tempo, music_on;
static u8 shake, tick3, radar_cam;

static s16 near_d, near_x;

/* debug block, read by the emulator smoke test */
static volatile u8 __at(0xDF00) dbg[16];
static u8 last_tick;
static u16 slow_frames, loops;

/* ---- helpers ------------------------------------------------------------ */
static u8 rnd(void)
{
	u16 s = rng_s;
	s ^= s << 7;
	s ^= s >> 9;
	s ^= s << 8;
	rng_s = s;
	return (u8)s;
}

static s16 adiff(s16 a, s16 b)
{
	return a > b ? a - b : b - a;
}

static u8 onscreen(s16 x)
{
	s16 sx = x - camx;
	return sx > -32 && sx < 288;
}

/* ---- sound (the driver itself runs in the VBlank interrupt, see lib.s) --- */
static void sfx_tone(u16 period, s8 delta, u8 len)
{
	sa_t = 0;
	sa_p = period;
	sa_d = delta;
	sa_t = len;
}

static void sfx_noise(u8 len)
{
	if (len > sn_t) sn_t = len;
}

static void music_stop(void)
{
	__asm__("di");
	mus_a[4] = 0; mus_a[5] = 0;
	mus_b[4] = 0; mus_b[5] = 0;
	__asm__("ei");
	psg(8, 0);
	psg(9, 0);
}

static void music_play(const u8 *bass, const u8 *melody, u8 tempo)
{
	music_stop();
	cur_bass = bass;
	cur_melody = melody;
	cur_tempo = tempo;
	if (!music_on) return;
	__asm__("di");
	mus_tempo = tempo;
	mus_a[0] = mus_a[4] = (u8)(u16)bass;
	mus_a[1] = mus_a[5] = (u8)((u16)bass >> 8);
	mus_a[2] = 1; mus_a[3] = 0; mus_a[6] = 9; mus_a[7] = 0;
	mus_b[0] = mus_b[4] = (u8)(u16)melody;
	mus_b[1] = mus_b[5] = (u8)((u16)melody >> 8);
	mus_b[2] = 1; mus_b[3] = 0; mus_b[6] = 11; mus_b[7] = 0;
	__asm__("ei");
}

static void music_toggle(void)
{
	music_on ^= 1;
	if (music_on) music_play(cur_bass, cur_melody, cur_tempo);
	else music_stop();
}

static void sound_init(void)
{
	sa_t = 0;
	sn_t = 0;
	music_on = 1;
	psg(8, 0);
	psg(9, 0);
	psg(10, 0);
	psg(6, 16);
	psg(7, 0x9C);		/* tone on A and B, noise on C */
}

static void jingle(const u8 *notes)
{
	/* pairs of (note, VBlanks) on channel B; 0 ends. Music must be stopped. */
	u8 n;
	while (*notes) {
		u16 p = note_tab[notes[0]];
		psg(2, (u8)p);
		psg(3, (u8)(p >> 8));
		psg(9, 12);
		for (n = notes[1]; n; n--) wait_vbl();
		notes += 2;
	}
	psg(9, 0);
}

/* ---- text --------------------------------------------------------------- */
static void at(u8 col, u8 y)
{
	txt_addr = ((u16)y << 7) + ((u16)col << 2);
}

static void print(const char *s)
{
	while (*s) putc(*s++);
}

static void put2(u8 v)
{
	u8 t = 0;
	while (v >= 10) { v -= 10; t++; }
	putc('0' + t);
	putc('0' + v);
}

static void put3(u8 v)
{
	u8 h = 0;
	while (v >= 100) { v -= 100; h++; }
	putc('0' + h);
	put2(v);
}

/* ---- VDP ---------------------------------------------------------------- */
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

static void build_sat(void)
{
	static u8 i, n, pat;
	static Heli *h;
	static Expl *e;
	sat_n = 0;
	pat = (frame & 1) ? P_HELI_B : P_HELI_A;
	for (i = 0, h = heli; i < 2; i++, h++) {
		if (h->dead) continue;
		spr_top = 168 - h->alt;
		spr_pat = h->facing < 0 ? pat + 4 : pat;
		spr_kind = i ? C_HELI_A | 0x20 : C_HELI_A;
		spr(h->x - 8);
	}
	sat_proj();
	for (i = MAX_EXPL, e = expl; i; i--, e++) {
		if (!e->t) continue;
		spr_top = GROUND_Y - 8 - e->alt;
		if (e->t > 4) { spr_pat = P_EXPL_A; spr_kind = C_EXPL_A; }
		else { spr_pat = P_EXPL_B; spr_kind = C_EXPL_B; }
		spr(e->x - 8);
	}
	spr_top = GROUND_Y - BALLOON_ALT - 6;
	spr_pat = P_BALLOON;
	for (i = 0; i < N_BUNKER; i++) {
		if (balloons[i].dead) continue;
		spr_kind = C_BALLOON | (bunkers[i].side << 5);
		spr(bunker_x[i] - 8);
	}
	n = sat_n;
	sat_units();
	ground_sprites = sat_n - n;
	sat[(u8)(sat_n << 2)] = HIDE_END;
}

/* ---- structures in the bitmap -------------------------------------------- */
static void sync_structs(void)
{
	u8 i, v;
	for (i = 0; i < N_BUNKER; i++) {
		Bunker *b = &bunkers[i];
		v = b->dead ? V_RUBBLE : b->side == NEUTRAL ? V_BUNKER_N : V_BUNKER_L + b->side;
		if (sobj[i].var != v) { sobj[i].var = v; sobj[i].dirty = 1; }
	}
	for (i = 0; i < N_TURRET; i++) {
		Turret *t = &turrets[i];
		v = t->dead ? V_TURRET_OFF : t->side == LEFT ? V_TURRET_L : V_TURRET_R;
		if (sobj[4 + i].var != v) { sobj[4 + i].var = v; sobj[4 + i].dirty = 1; }
	}
	structs_changed = 0;
	blit_left = N_SOBJ;
}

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

static void camera(void)
{
	Heli *h = &heli[0];
	s16 t = (s16)h->x - 128 + (h->facing < 0 ? -32 : 32), d, old = camx;
	u8 ph;
	if (t < 0) t = 0;
	if (t > CAM_MAX) t = CAM_MAX;
	d = t - camf;
	if (d > 200 || d < -200) {	/* respawn: cut instead of panning */
		camf = t;
		camx = camf & ~1;
		redraw_structs();
	} else {
		if (d > 3) d = 3;
		if (d < -3) d = -3;
		camf += d;
		camx = camf & ~1;
	}
	if (camx == old) return;
	blit_left = N_SOBJ;
	ph = (u8)(camx >> 4);
	if (ph != radar_cam) radar_window(ph);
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

/* ---- combat ------------------------------------------------------------- */
static void add_expl(s16 x, s16 alt, u8 big)
{
	u8 i, best = 0;
	for (i = 0; i < MAX_EXPL; i++)
		if (expl[i].t < expl[best].t) best = i;
	expl[best].x = x;
	expl[best].alt = alt < 0 ? 0 : (u8)alt;
	expl[best].t = 8;
	if (onscreen(x)) {
		sfx_noise(big ? 28 : 16);
		if (big) shake = 5;
	}
}

static void heli_reset(u8 i)
{
	Heli *h = &heli[i];
	h->dead = 0;
	h->landed = 1;
	h->facing = i ? -1 : 1;
	h->x = pad_x[i];
	h->xf = 0;
	h->vx = 0;
	h->alt = 0;
	h->af = 0;
	h->vy = 0;
	h->hp = 20;
	h->fuel = 100;
	h->fuelt = 0;
	h->ammo = 64;
	h->bombs = 10;
	h->missiles = 2;
	h->men = 2;
	h->guncd = 0;
	h->bombcd = 0;
	h->dvx = 0;
	h->dvy = 0;
}

static void heli_crash(u8 i)
{
	Heli *h = &heli[i];
	if (h->dead) return;
	h->dead = 1;
	h->respawn = 90;
	add_expl(h->x, h->alt + 4, 1);
}

static void dmg_heli(u8 i, u8 d)
{
	Heli *h = &heli[i];
	if (h->dead) return;
	h->hp -= d;
	if (h->hp <= 0) { h->hp = 0; heli_crash(i); }
}

static void dmg_unit(Unit *u, u8 d)
{
	u->hp -= d;
	if (u->hp <= 0) {
		u->type = U_NONE;
		add_expl(u->x, 6, 0);
	}
}

static void dmg_turret(u8 i, u8 d)
{
	Turret *t = &turrets[i];
	t->hp -= d;
	if (t->hp <= 0) {	/* disabled, an engineer can rebuild it */
		t->hp = 0;
		t->dead = 1;
		structs_changed = 1;
		add_expl(turret_x[i], 8, 1);
	}
}

static void dmg_bunker(u8 i, u8 d)
{
	Bunker *b = &bunkers[i];
	b->hp -= d;
	if (b->hp <= 0) {
		b->dead = 1;
		structs_changed = 1;
		add_expl(bunker_x[i], 8, 1);
	}
}

static void dmg_balloon(u8 i, u8 d)
{
	Balloon *b = &balloons[i];
	b->hp -= d;
	if (b->hp <= 0) {
		b->dead = 1;
		b->respawn = 94;	/* 25 s in think ticks */
		if (onscreen(bunker_x[i])) sfx_tone(0x40, 12, 8);
	}
}

/* marks the 64 px cells around x as holding a ground target of `side` */
static void occ_mark(u8 side, s16 x)
{
	u8 *o = occ[side];
	o[(u8)((x - 28) >> 6) & 31] = 1;
	o[(u8)((x + 28) >> 6) & 31] = 1;
}

static void occ_rebuild(void)
{
	u8 i;
	Unit *u = units;
	for (i = 0; i < 33; i++) { occ[0][i] = 0; occ[1][i] = 0; }
	for (i = 0; i < MAX_UNITS; i++, u++)
		if (u->type) occ_mark(u->side, u->x);
	for (i = 0; i < N_TURRET; i++)
		if (!turrets[i].dead && turrets[i].side != NEUTRAL) occ_mark(turrets[i].side, turret_x[i]);
	for (i = 0; i < N_BUNKER; i++)
		if (!bunkers[i].dead && bunkers[i].side != NEUTRAL) occ_mark(bunkers[i].side, bunker_x[i]);
}

/*
 * Tests the point (h_px, h_alt), grown by (h_rx, h_ry), against everything a
 * projectile fired by h_side can hit. HIT_ALL damages every target (splash),
 * HIT_FIRST the first one, HIT_TEST none. Returns non-zero on any hit.
 * Arguments are globals: this runs for every projectile on every frame.
 */
static s16 h_px, h_alt;
static u8 h_side, h_rx, h_ry, h_dmg, h_mode;

static u8 hit_area(void)
{
	static u8 i, hits, foe, r;
	static Heli *h;
	static Unit *u;
	static s16 d;
	hits = 0;
	foe = h_side ^ 1;
	h = foe ? &heli[1] : &heli[0];
	if (!h->dead) {
		d = h_px - (s16)h->x;
		if (d < 0) d = -d;
		if (d <= 8 + h_rx) {
			d = h_alt - 5 - h->alt;
			if (d < 0) d = -d;
			if (d <= 5 + h_ry) {
				if (h_mode == HIT_TEST) return 1;
				dmg_heli(foe, h_dmg);
				if (h_mode == HIT_FIRST) return 1;
				hits = 1;
			}
		}
	}
	if (h_alt >= BALLOON_ALT - 7 - h_ry && h_alt <= BALLOON_ALT + 7 + h_ry) {
		for (i = 0; i < N_BUNKER; i++) {
			if (balloons[i].dead || bunkers[i].side == h_side) continue;
			if (adiff(h_px, bunker_x[i]) > 6 + h_rx) continue;
			if (h_mode == HIT_TEST) return 1;
			dmg_balloon(i, h_dmg);
			if (h_mode == HIT_FIRST) return 1;
			hits = 1;
		}
	}
	if (h_alt > 15 + h_ry || !occ[foe][(u8)(h_px >> 6) & 31]) return hits;
	if (h_alt <= 12 + h_ry) {
		for (i = MAX_UNITS, u = units; i; i--, u++) {
			if (!u->type || u->side == h_side) continue;
			d = h_px - u->x;
			if (d < 0) d = -d;
			r = u->type >= U_INF ? 5 : 7;
			if (d > r + h_rx) continue;
			if (h_mode == HIT_TEST) return 1;
			dmg_unit(u, h_dmg);
			if (h_mode == HIT_FIRST) return 1;
			hits = 1;
		}
	}
	for (i = 0; i < N_TURRET; i++) {
		if (turrets[i].dead || turrets[i].side != foe) continue;
		if (adiff(h_px, turret_x[i]) > 6 + h_rx) continue;
		if (h_mode == HIT_TEST) return 1;
		dmg_turret(i, h_dmg);
		if (h_mode == HIT_FIRST) return 1;
		hits = 1;
	}
	if (h_alt > 10 + h_ry) return hits;
	for (i = 0; i < N_BUNKER; i++) {
		if (bunkers[i].dead || bunkers[i].side != foe) continue;
		if (adiff(h_px, bunker_x[i]) > 15 + h_rx) continue;
		if (h_mode == HIT_TEST) return 1;
		dmg_bunker(i, h_dmg);
		if (h_mode == HIT_FIRST) return 1;
		hits = 1;
	}
	return hits;
}

static void spawn_proj(u8 kind, u8 side, s16 px, u8 alt, s8 vx, s8 vy, u8 dmg, u8 life, u8 tgt)
{
	u8 i;
	Proj *p = proj;
	if (px < 0 || px >= WORLD_W) return;
	for (i = 0; i < MAX_PROJ; i++, p++) {
		if (p->kind) continue;
		p->kind = kind;
		p->side = side;
		p->x = (u16)px << 4;
		p->y = (s16)alt << 4;
		p->vx = vx;
		p->vy = vy;
		p->dmg = dmg;
		p->life = life;
		p->tgt = tgt;
		return;
	}
}

static void spawn_unit(u8 type, u8 side, s16 x)
{
	u8 i;
	Unit *u = units;
	for (i = 0; i < MAX_UNITS; i++, u++) {
		if (u->type) continue;
		u->type = type;
		u->side = side;
		u->x = x;
		u->hp = unit_hp[type];
		u->mv = unit_mv[type];
		u->cool = 0;
		u->go = GO_ADVANCE;
		occ_mark(side, x);
		return;
	}
}

/* fires a homing missile from (px, alt) at target id `tgt` (see Proj.tgt) */
static void fire_missile(u8 side, s16 px, u8 alt, u8 tgt, s16 tx)
{
	spawn_proj(K_MISSILE, side, px, alt, tx >= px ? 21 : -21, 0, 12, 180, tgt);
	if (onscreen(px)) sfx_tone(0x180, -12, 16);
}

static Proj P;		/* the projectile being updated (fixed copy: fast access) */

static void blast(u8 big)
{
	add_expl(h_px, h_alt, 1);
	h_rx = h_ry = big ? 11 : 6;
	h_dmg = P.dmg;
	h_mode = HIT_ALL;
	hit_area();
	P.kind = K_NONE;
}

static void proj_step(void)
{
	static u8 k;
	static s16 tx, ty;
	k = P.kind;
	if (--P.life == 0) {
		if (k == K_MISSILE) add_expl(P.x >> 4, P.y >> 4, 0);
		P.kind = K_NONE;
		return;
	}
	if (k == K_BOMB) {
		if (P.vy > -64) P.vy--;
	} else if (k == K_PARA) {
		if (P.vx > 0) P.vx--;
		else if (P.vx < 0) P.vx++;
	} else if (k == K_MISSILE) {	/* steer towards the target */
		u8 ok = 0;
		if (P.tgt >= 16) {
			Heli *h = &heli[P.tgt - 16];
			if (!h->dead) { tx = h->x; ty = h->alt + 5; ok = 1; }
		} else {
			Unit *u = &units[P.tgt];
			if (u->type && u->side != P.side) { tx = u->x; ty = 6; ok = 1; }
		}
		if (ok) {
			if (tx > (s16)(P.x >> 4)) { if (P.vx < 21) P.vx += 3; }
			else if (P.vx > -21) P.vx -= 3;
			if (ty > (P.y >> 4)) { if (P.vy < 27) P.vy += 3; }
			else if (P.vy > -27) P.vy -= 3;
		}
	}
	P.x += (s16)P.vx << 1;	/* velocities are 1/8 px per tick */
	P.y += (s16)P.vy << 1;
	if (P.x >= 0x8000u) { P.kind = K_NONE; return; }
	h_px = P.x >> 4;
	h_side = P.side;
	if (P.y <= 0) {		/* touched the ground */
		h_alt = 0;
		if (k == K_PARA) spawn_unit(U_INF, P.side, h_px);
		else if (k >= K_BOMB) blast(k == K_BOMB);
		P.kind = K_NONE;
		return;
	}
	h_alt = P.y >> 4;
	if (h_alt > 170) { P.kind = K_NONE; return; }
	if (k == K_PARA) return;
	if (k <= K_SHELL) {
		h_rx = 4;	/* fast shots move up to 8 px per tick */
		h_ry = 2;
		h_dmg = P.dmg;
		h_mode = HIT_FIRST;
		if (hit_area()) P.kind = K_NONE;
	} else {
		h_rx = h_ry = 0;
		h_mode = HIT_TEST;
		if (hit_area()) blast(k == K_BOMB);
	}
}

static void projectiles(void)
{
	static u8 i;
	static Proj *p;
	for (i = MAX_PROJ, p = proj; i; i--, p++) {
		if (!p->kind) continue;
		__builtin_memcpy(&P, p, 11);
		proj_step();
		__builtin_memcpy(p, &P, 11);
	}
}

/* ---- helicopters -------------------------------------------------------- */
static Heli H;		/* the helicopter being updated */

static void self_crash(void)
{
	H.dead = 1;
	H.respawn = 90;
	add_expl(H.x, H.alt + 4, 1);
}

static void heli_step(u8 i)
{
	static s16 dvx, dvy;
	static u8 nofuel, b;
#define h (&H)
	if (h->guncd) h->guncd--;
	if (h->bombcd) h->bombcd--;

	/* flight: velocity eases towards the wanted velocity */
	dvx = h->dvx;
	dvy = h->dvy;
	nofuel = h->fuel == 0;
	if (nofuel) {
		dvx = 0;
		dvy = -460;	/* engine out */
	} else {		/* flare: slow the descent close to the ground */
		s16 lim = -(((s16)h->alt << 4) + 80);
		if (dvy < lim) dvy = lim;
	}
	h->vx += (dvx - h->vx) >> 3;
	h->vy += (dvy - h->vy) >> 3;
	{
		u16 t = (u16)h->xf + (u8)h->vx;
		h->xf = (u8)t;
		h->x += (h->vx >> 8) + (t >> 8);
	}
	if (h->x < 8) { h->x = 8; h->vx = 0; }
	if (h->x > WORLD_W - 8) { h->x = WORLD_W - 8; h->vx = 0; }
	if (h->landed && h->vy <= 0) {
		h->vy = 0;
	} else {
		u16 cur = ((u16)h->alt << 8) | h->af;
		if (h->vy < 0) {
			u16 d = -h->vy;
			if (d >= cur) {		/* touchdown */
				u8 crashed = nofuel || h->vy < -400;
				cur = 0;
				h->vy = 0;
				h->vx -= h->vx >> 2;
				h->landed = 1;
				if (crashed) {
					h->alt = 0;
					self_crash();
					return;
				}
			} else {
				cur -= d;
			}
		} else {
			cur += h->vy;
			if (cur > ((u16)MAX_ALT << 8)) { cur = (u16)MAX_ALT << 8; h->vy = 0; }
		}
		h->alt = cur >> 8;
		h->af = (u8)cur;
	}
	if (h->alt) {
		h->landed = 0;
		if (++h->fuelt >= 21) { h->fuelt = 0; if (h->fuel) h->fuel--; }
	}
	if (h->vx > 42) h->facing = 1;
	else if (h->vx < -42) h->facing = -1;

	/* hostile balloons: damage and bounce off */
	if (h->alt > BALLOON_ALT - 16 && h->alt < BALLOON_ALT + 6) {
		for (b = 0; b < N_BUNKER; b++) {
			if (balloons[b].dead || balloons[b].contact || bunkers[b].side == i) continue;
			if (adiff(h->x, bunker_x[b]) >= 14) continue;
			balloons[b].contact = 4;
			h->vx = -h->vx + ((s16)h->x > bunker_x[b] ? 86 : -86);
			if (h->vy > -86) h->vy = -86;
			add_expl(h->x, h->alt + 5, 0);
			h->hp -= 4;
			if (h->hp <= 0) { h->hp = 0; self_crash(); return; }
		}
	}

	/* resupply and repair on the own landing pad */
	if (h->landed && adiff(h->x, pad_x[i]) <= 13) {
		u8 t = ++h->supt;
		if (h->fuel < 100) h->fuel++;
		if (!(t & 1) && h->ammo < 64) h->ammo++;
		if (!(t & 15) && h->bombs < 10) h->bombs++;
		if (!(t & 63) && h->missiles < 2) h->missiles++;
		if (!(t & 31) && h->men < 2) h->men++;
		if (!(t & 7) && h->hp < 20) h->hp++;
	}

	/* weapons */
	if (h->fire && h->ammo && !h->guncd && !h->landed) {
		h->guncd = 4;
		h->ammo--;
		spawn_proj(K_BULLET, i, h->facing < 0 ? h->x - 10 : h->x + 10, h->alt + 6,
			   (h->facing < 0 ? -64 : 64) + (s8)(h->vx >> 5), (s8)(h->vy >> 7), 1, 20, 0);
		if (onscreen(h->x)) sfx_tone(0x50, 10, 4);
	}
	if (h->bomb && h->bombs && !h->bombcd && h->alt > 6) {
		h->bombcd = 10;
		h->bombs--;
		spawn_proj(K_BOMB, i, h->x, h->alt, (s8)(h->vx >> 5),
			   h->vy < 0 ? (s8)(h->vy >> 5) : 0, 14, 255, 0);
		if (onscreen(h->x)) sfx_tone(0x60, 4, 24);
	}
	if (h->reqmis) {
		u8 best = 0xFF, k;
		s16 bd = 256, d, tx = 0;
		Unit *u = units;
		Heli *o = &heli[i ^ 1];
		if (h->missiles) {
			for (k = 0; k < MAX_UNITS; k++, u++) {
				if (!u->type || u->side == i) continue;
				d = adiff(h->x, u->x);
				if (d < (s16)h->alt) d = h->alt;
				if (d < bd) { bd = d; best = k; tx = u->x; }
			}
			if (!o->dead) {
				d = adiff(h->x, o->x);
				if (d < adiff(h->alt, o->alt)) d = adiff(h->alt, o->alt);
				if (d < bd) { bd = d; best = 16 + (i ^ 1); tx = o->x; }
			}
		}
		if (best != 0xFF) {
			h->missiles--;
			fire_missile(i, h->x, h->alt + 6, best, tx);
		} else if (i == LEFT) {
			sfx_tone(0x300, 0, 6);	/* nothing to lock on / no missiles */
		}
	}
	if (h->reqpara && h->men && h->alt > 13) {
		h->men--;
		spawn_proj(K_PARA, i, h->x, h->alt, (s8)(h->vx >> 6), -5, 0, 255, 0);
	}
	h->reqmis = 0;
	h->reqpara = 0;
}
#undef h

static void heli_update(u8 i)
{
	Heli *h = &heli[i];
	if (h->dead) {
		if (--h->respawn == 0) heli_reset(i);
		return;
	}
	/* work on a fixed copy: direct addressing is much faster than h-> */
	__builtin_memcpy(&H, h, sizeof(Heli));
	heli_step(i);
	__builtin_memcpy(&heli[i], &H, sizeof(Heli));
}

/* ---- ground units ------------------------------------------------------- */
/* nearest enemy ground unit within `range`; sets near_d / near_x */
static u8 nearest_unit(u8 side, s16 x, s16 range)
{
	u8 i, best = 0xFF;
	Unit *u = units;
	near_d = range;
	for (i = 0; i < MAX_UNITS; i++, u++) {
		s16 d;
		if (!u->type || u->side == side) continue;
		d = adiff(x, u->x);
		if (d < near_d) { near_d = d; near_x = u->x; best = i; }
	}
	return best;
}

static void unit_think(Unit *u)
{
	u8 side = u->side, foe = side ^ 1, i;
	s8 dir = side ? -1 : 1;
	s16 x = u->x;

	if (u->cool) u->cool--;
	if (x == base_x[foe]) {		/* reached the enemy base */
		if (u->type == U_VAN) status = side + 1;
		u->type = U_NONE;	/* others have done their job: free the slot */
		return;
	}
	switch (u->type) {
	case U_TANK: {
		u8 found = nearest_unit(side, x, 66) != 0xFF;
		for (i = 0; i < N_TURRET; i++) {
			s16 d;
			if (turrets[i].dead || turrets[i].side != foe) continue;
			d = adiff(x, turret_x[i]);
			if (d < near_d) { near_d = d; near_x = turret_x[i]; found = 1; }
		}
		for (i = 0; i < N_BUNKER; i++) {
			s16 d;
			if (bunkers[i].dead || bunkers[i].side != foe) continue;
			d = adiff(x, bunker_x[i]);
			if (d < near_d) { near_d = d; near_x = bunker_x[i]; found = 1; }
		}
		if (!found) { u->go = GO_ADVANCE; break; }
		u->go = GO_STOP;
		if (!u->cool) {
			s8 d = near_x >= x ? 1 : -1;
			u->cool = 6;
			spawn_proj(K_SHELL, side, x + d * 9, 6, d * 16, 0, 8, 45, 0);
			if (onscreen(x)) sfx_tone(0xA0, 16, 5);
		}
		break;
	}
	case U_INF:
		for (i = 0; i < N_BUNKER; i++) {
			Bunker *b = &bunkers[i];
			if (b->dead || b->side == side || adiff(x, bunker_x[i]) > 4) continue;
			b->side = side;		/* two men stay to hold it */
			b->hp = 40;
			structs_changed = 1;
			if (onscreen(x)) sfx_tone(0x100, -8, 16);
			u->hp -= 2;
			if (u->hp <= 0) { u->type = U_NONE; return; }
		}
		if (nearest_unit(side, x, 33) == 0xFF) { u->go = GO_ADVANCE; break; }
		u->go = GO_STOP;
		if (!u->cool) {
			s8 d = near_x >= x ? 1 : -1;
			u->cool = 2;
			spawn_proj(K_BULLET, side, x + d * 6, 5, d * 26, 0, 1, 14, 0);
		}
		break;
	case U_ENG: {
		u8 best = 0xFF;
		s16 bd = 1024;
		for (i = 0; i < N_TURRET; i++) {
			Turret *t = &turrets[i];
			s16 d;
			if (!t->dead && (t->side != side || t->hp >= TURRET_HP)) continue;
			d = adiff(x, turret_x[i]);
			if (d < bd) { bd = d; best = i; }
		}
		if (best == 0xFF) { u->go = GO_ADVANCE; break; }
		if (bd > 4) {	/* walk to the job, which may be behind us */
			u->go = ((turret_x[best] > x) == (dir > 0)) ? GO_ADVANCE : GO_BACK;
		} else {
			Turret *t = &turrets[best];
			u->go = GO_STOP;
			t->hp += 2;
			if (t->hp >= TURRET_HP) {
				t->hp = TURRET_HP;
				if (t->dead) {
					t->dead = 0;
					t->side = side;
					structs_changed = 1;
					if (onscreen(x)) sfx_tone(0x100, -8, 16);
				}
				u->type = U_NONE;	/* the crew stays with the turret */
			}
		}
		break;
	}
	case U_LAUNCHER: {
		Heli *h = &heli[foe];
		if (h->dead || h->alt < 2 || adiff(x, h->x) >= 87) { u->go = GO_ADVANCE; break; }
		u->go = GO_STOP;
		if (!u->cool) {
			u->cool = 17;
			fire_missile(side, x, 16, 16 + foe, h->x);
		}
		break;
	}
	default:
		break;
	}
}

static void units_move(void)
{
	u8 i;
	Unit *u = units;
	for (i = 0; i < MAX_UNITS; i++, u++) {
		s8 d;
		if (!u->type || u->go == GO_STOP) continue;
		if (--u->mv) continue;
		u->mv = unit_mv[u->type];
		d = u->side ? -1 : 1;
		if (u->go == GO_BACK) d = -d;
		u->x += d;
		if (u->x < base_x[0]) u->x = base_x[0];
		if (u->x > base_x[1]) u->x = base_x[1];
	}
}

static void turret_think(u8 i)
{
	Turret *t = &turrets[i];
	u8 side = t->side, k;
	s16 tx = turret_x[i], bd = 84, bx = 0, by = 0, d, dy, m;
	Unit *u = units;
	Heli *h;
	if (t->dead || side == NEUTRAL) return;
	for (k = 0; k < MAX_UNITS; k++, u++) {
		if (!u->type || u->side == side) continue;
		d = adiff(tx, u->x);
		if (d < bd) { bd = d; bx = u->x - tx; by = 6 - 14; }
	}
	h = &heli[side ^ 1];
	if (!h->dead) {
		dy = (s16)h->alt + 5 - 14;
		d = adiff(tx, h->x);
		if (d < dy) d = dy;
		if (d < bd) { bd = d; bx = (s16)h->x - tx; by = dy; }
	}
	if (bd == 84) return;
	m = bx < 0 ? -bx : bx;
	d = by < 0 ? -by : by;
	if (d > m) m = d;
	if (!m) m = 1;
	spawn_proj(K_BULLET, side, tx, 14, (s8)(bx * 28 / m), (s8)(by * 28 / m), 1, 28, 0);
	if (onscreen(tx)) sfx_tone(0x70, 10, 3);
}

static void balloon_tick(u8 i)
{
	Balloon *b = &balloons[i];
	if (b->contact) b->contact--;
	if (b->dead && !bunkers[i].dead && --b->respawn == 0) {
		b->dead = 0;
		b->hp = 3;
	}
}

/* ---- economy ------------------------------------------------------------ */
static u8 count_type(u8 side, u8 type)
{
	u8 i, n = 0;
	for (i = 0; i < MAX_UNITS; i++)
		if (units[i].type == type && units[i].side == side) n++;
	for (i = 0; i < qlen[side]; i++)
		if (queue[side][i].type == type) n++;
	return n;
}

static u8 order(u8 side, u8 type)
{
	u8 i, n = qlen[side];
	if (status || funds[side] < price[type] || n >= 4) return 0;
	for (i = 0; i < MAX_UNITS; i++)
		if (units[i].type && units[i].side == side) n++;
	if (n >= SIDE_CAP) return 0;
	funds[side] -= price[type];
	queue[side][qlen[side]].type = type;
	queue[side][qlen[side]].time = build_time[type];
	qlen[side]++;
	if (side == LEFT) hud_qdirty = 1;
	return 1;
}

static void economy(void)
{
	u8 s, i;
	for (s = 0; s < 2; s++) {
		if (++fundt[s] >= fundint[s]) {
			fundt[s] = 0;
			if (funds[s] < 99) funds[s]++;
		}
		if (!qlen[s]) continue;
		if (--queue[s][0].time) continue;
		spawn_unit(queue[s][0].type, s, spawn_x[s] + (rnd() & 7) - 4);
		qlen[s]--;
		for (i = 0; i < qlen[s]; i++) queue[s][i] = queue[s][i + 1];
		if (s == LEFT) {
			hud_qdirty = 1;
			sfx_tone(0xC0, -6, 8);
		}
	}
}

/* ---- CPU side ----------------------------------------------------------- */
static void commander(void)
{
	u8 f, my_t, their_t, claimable = 0, i, choice = U_NONE;
	if (cmd_timer) { cmd_timer--; return; }
	cmd_timer = d_cmd_min[difficulty] + (((u16)rnd() * d_cmd_span[difficulty]) >> 8);
	f = funds[RIGHT];
	my_t = count_type(RIGHT, U_TANK);
	their_t = count_type(LEFT, U_TANK);
	for (i = 0; i < N_TURRET; i++) claimable |= turrets[i].dead;

	if (!heli[LEFT].dead && count_type(RIGHT, U_LAUNCHER) < 2 && f >= 3) choice = U_LAUNCHER;
	else if (claimable && !count_type(RIGHT, U_ENG) && f >= 2 && rnd() < 128) choice = U_ENG;
	else if (my_t <= their_t && f >= 4) choice = U_TANK;
	else if (f >= 5 && rnd() < 77) choice = U_INF;
	else if (!count_type(RIGHT, U_VAN) && my_t > their_t && f >= 2) choice = U_VAN;
	else if (f >= 10) choice = U_VAN;
	if (choice) order(RIGHT, choice);
}

static void pilot_think(void)
{
	Heli *h = &heli[RIGHT], *foe = &heli[LEFT];
	u8 need, i, best = 0xFF;
	s16 bs = -32000;
	Unit *u = units;

	if (ps_state == PS_RESUPPLY) {
		if (h->landed && h->fuel > 95 && h->ammo > 51) ps_state = PS_PATROL;
		return;
	}
	need = (u8)(adiff(h->x, pad_x[RIGHT]) >> 5) + 10;
	if (need < 30) need = 30;
	if (h->fuel < need || h->hp <= 8 || (h->ammo < 6 && !h->bombs && !h->missiles)) {
		ps_state = PS_RESUPPLY;
		return;
	}
	if (h->bombs) {		/* bomb the most dangerous ground unit, vans first */
		for (i = 0; i < MAX_UNITS; i++, u++) {
			s16 score;
			u8 w;
			if (u->type == U_NONE || u->side == RIGHT) continue;
			w = u->type == U_VAN ? 3 : u->type == U_TANK ? 2 : 1;
			score = (s16)w * (128 + (u->x >> 3)) - (adiff(u->x, h->x) >> 2);
			if (score > bs) { bs = score; best = i; }
		}
		if (best != 0xFF) {
			ps_state = PS_STRIKE;
			ps_target = best;
			return;
		}
	}
	if (!foe->dead && adiff(foe->x, h->x) < 358 && h->ammo >= 6) {
		ps_state = PS_DOGFIGHT;
		return;
	}
	ps_state = PS_PATROL;
	bs = WORLD_W / 2;	/* patrol behind the most advanced friendly unit */
	for (i = 0, u = units; i < MAX_UNITS; i++, u++)
		if (u->type && u->side == RIGHT && u->x < bs) bs = u->x;
	bs += 31;
	if (bs > WORLD_W - 51) bs = WORLD_W - 51;
	ps_tx = bs;
}

static void pilot(void)
{
	Heli *h = &heli[RIGHT], *foe = &heli[LEFT];
	s16 tx = h->x, ty = h->alt, d;
	if (h->dead) return;
	if (ps_miscd) ps_miscd--;
	if (ps_timer) {
		ps_timer--;
	} else {
		ps_timer = d_react[difficulty] + (rnd() & 7);
		pilot_think();
	}
	h->fire = 0;
	h->bomb = 0;
	switch (ps_state) {
	case PS_RESUPPLY:
		tx = pad_x[RIGHT];
		ty = adiff(h->x, tx) < 8 ? 0 : 40;
		break;
	case PS_STRIKE: {
		Unit *u = &units[ps_target];
		if (!u->type || u->side == RIGHT) { ps_state = PS_PATROL; break; }
		tx = u->x;
		ty = 50;
		if (adiff(h->x, tx) < 7 && h->bombs) h->bomb = 1;
		break;
	}
	case PS_DOGFIGHT:
		if (foe->dead) { ps_state = PS_PATROL; break; }
		d = adiff(foe->x, h->x);
		tx = (s16)foe->x + (h->x > foe->x ? 46 : -46);	/* hold a standoff distance */
		ty = foe->alt < 13 ? 13 : foe->alt;
		if (adiff(foe->alt, h->alt) < 9 && d < 97 &&
		    (foe->x > h->x) == (h->facing > 0) && rnd() < d_acc[difficulty])
			h->fire = 1;
		if (!ps_miscd && h->missiles && d < 205 && !foe->landed) {
			h->reqmis = 1;
			ps_miscd = d_miscd[difficulty];
		}
		break;
	default: {
		u8 t = (u8)(gtime >> 2) & 31;
		tx = ps_tx;
		ty = 49 + (t < 16 ? t : 31 - t);
		break;
	}
	}
	d = tx - (s16)h->x;
	h->dvx = d > 33 ? 600 : d < -33 ? -600 : d * 18;
	d = ty - (s16)h->alt;
	h->dvy = d > 26 ? 484 : d < -26 ? -484 : d * 18;
}

/* ---- player input ------------------------------------------------------- */
#define K8_SPACE 0x01
#define K8_LEFT 0x10
#define K8_UP 0x20
#define K8_DOWN 0x40
#define K8_RIGHT 0x80
#define K5_T 0x02
#define K5_V 0x08
#define K5_X 0x20
#define K5_Z 0x80
#define K4_M 0x04
#define K4_P 0x20
#define K3_C 0x01
#define K3_E 0x04
#define K3_I 0x40
#define K6_F1 0x20
#define K7_ESC 0x04

static void read_keys(void)
{
	u8 i;
	for (i = 0; i < 6; i++) keys_old[i] = keys_now[i];
	keys_now[0] = key_row(8);
	keys_now[1] = key_row(5);
	keys_now[2] = key_row(4);
	keys_now[3] = key_row(3);
	keys_now[4] = key_row(6);
	keys_now[5] = key_row(7);
}

#define PRESSED(row, mask) ((keys_now[row] & (mask)) && !(keys_old[row] & (mask)))

static void buy(u8 type)
{
	if (!order(LEFT, type)) sfx_tone(0x300, 0, 6);
}

static void player_input(void)
{
	Heli *h = &heli[LEFT];
	u8 k = keys_now[0], j = joy_read();
	h->dvx = ((k & K8_RIGHT) || (j & 8)) ? 600 : ((k & K8_LEFT) || (j & 4)) ? -600 : 0;
	h->dvy = ((k & K8_UP) || (j & 1)) ? 484 : ((k & K8_DOWN) || (j & 2)) ? -484 : 0;
	h->fire = (k & K8_SPACE) | (j & 0x10);
	h->bomb = (keys_now[1] & K5_Z) | (j & 0x20);
	if (PRESSED(1, K5_X)) h->reqmis = 1;
	if (PRESSED(3, K3_C)) h->reqpara = 1;
	if (PRESSED(1, K5_T)) buy(U_TANK);
	if (PRESSED(2, K4_M)) buy(U_LAUNCHER);
	if (PRESSED(1, K5_V)) buy(U_VAN);
	if (PRESSED(3, K3_I)) buy(U_INF);
	if (PRESSED(3, K3_E)) buy(U_ENG);
}

/* ---- HUD ---------------------------------------------------------------- */
static void hud_init(void)
{
	u8 i;
	txt_col = 0xDD;
	at(0, 8); putc('$');
	at(4, 8); putc('H');
	at(8, 8); putc('F');
	at(13, 8); putc('G');
	at(17, 8); putc('B');
	at(21, 8); putc('M');
	at(24, 8); putc('P');
	txt_col = 0xCC;
	at(0, 16); print("T4 M3 V2 I5 E2");
	for (i = 0; i < 8; i++) hud_shown[i] = 0xFF;
	hud_qdirty = 1;
	rcnt[0] = rcnt[1] = rcnt[2] = 0;
	radar_cam = 0xFF;
	radar_window(0);
}

static void hud_step(void)
{
	Heli *h = &heli[LEFT];
	u8 f = frame & 7, v, i;
	txt_col = 0xFF;
	switch (f) {
	case 0: v = funds[LEFT]; if (v != hud_shown[0]) { hud_shown[0] = v; at(1, 8); put2(v); } break;
	case 1: v = h->hp; if (v != hud_shown[1]) { hud_shown[1] = v; at(5, 8); put2(v); } break;
	case 2: v = h->fuel; if (v != hud_shown[2]) { hud_shown[2] = v; at(9, 8); put3(v); } break;
	case 3: v = h->ammo; if (v != hud_shown[3]) { hud_shown[3] = v; at(14, 8); put2(v); } break;
	case 4: v = h->bombs; if (v != hud_shown[4]) { hud_shown[4] = v; at(18, 8); put2(v); } break;
	case 5:
		v = (h->missiles << 4) | h->men;
		if (v != hud_shown[5]) {
			hud_shown[5] = v;
			at(22, 8); putc('0' + h->missiles);
			at(25, 8); putc('0' + h->men);
		}
		break;
	case 6:
		if (hud_qdirty) {	/* build queue: one letter per order */
			hud_qdirty = 0;
			txt_col = 0xDD;
			at(16, 16);
			print("BUILD ");
			for (i = 0; i < 4; i++)
				putc(i < qlen[LEFT] ? unit_key[queue[LEFT][i].type] : ' ');
		}
		break;
	default:
		v = paused ? 1 : (h->fuel < 25 && !h->dead && !h->landed) ? 2 : 0;
		if (v != hud_shown[7]) {
			hud_shown[7] = v;
			txt_col = v == 2 ? 0xBB : 0xFF;
			at(27, 16);
			print(v == 1 ? "PAUSE" : v == 2 ? "FUEL!" : "     ");
			if (v == 2) sfx_tone(0x90, 0, 20);
		}
		break;
	}
}

static void rdot(s16 x, u8 row, u8 col)
{
	u16 a = ((u16)row << 7) + (x >> 4);
	vdp_dot2((col << 4) | col, a);
	*rp++ = a;
}

/* The radar is redrawn in three passes on different ticks to spread the
 * work: 0 = structures and helicopters, 1 = units 0-7, 2 = units 8-15. */
static void radar(u8 pass)
{
	static u8 i, n;
	static Unit *u;
	rp = rprev[pass];
	for (n = rcnt[pass]; n; n--) vdp_dot2(0, *rp++);
	rp = rprev[pass];
	if (!pass) {
		for (i = 0; i < N_BUNKER; i++)
			if (!bunkers[i].dead) rdot(bunker_x[i], 5, team_col[bunkers[i].side]);
		for (i = 0; i < N_TURRET; i++)
			rdot(turret_x[i], 5, turrets[i].dead ? 14 : team_col[turrets[i].side]);
		for (i = 0; i < 2; i++)
			if (!heli[i].dead) rdot(heli[i].x, 4 - (heli[i].alt >> 5), i ? 13 : 15);
	} else {
		u = pass == 1 ? units : units + 8;
		for (i = 8; i; i--, u++)
			if (u->type) rdot(u->x, 5, u->type == U_VAN ? 15 : team_col[u->side]);
	}
	rcnt[pass] = (u8)(rp - rprev[pass]);
}

/* ---- game --------------------------------------------------------------- */
static void world_init(void)
{
	u8 i;
	for (i = 0; i < MAX_UNITS; i++) units[i].type = U_NONE;
	for (i = 0; i < MAX_PROJ; i++) proj[i].kind = K_NONE;
	for (i = 0; i < MAX_EXPL; i++) expl[i].t = 0;
	for (i = 0; i < N_BUNKER; i++) {
		bunkers[i].side = NEUTRAL;
		bunkers[i].dead = 0;
		bunkers[i].hp = 40;
		balloons[i].dead = 0;
		balloons[i].contact = 0;
		balloons[i].hp = 3;
		sobj[i].x = bunker_x[i] - 24;
		sobj[i].w = 48;
		sobj[i].var = 0xFF;
	}
	for (i = 0; i < N_TURRET; i++) {
		turrets[i].side = turret_side0[i];
		turrets[i].dead = turret_side0[i] == NEUTRAL;
		turrets[i].hp = turrets[i].dead ? 0 : TURRET_HP;
		sobj[4 + i].x = turret_x[i] - 16;
		sobj[4 + i].w = 32;
		sobj[4 + i].var = 0xFF;
	}
	for (i = 0; i < 2; i++) {
		sobj[8 + i].x = base_x[i] - 24;
		sobj[8 + i].w = 48;
		sobj[8 + i].var = V_BASE_L + i;
		sobj[10 + i].x = pad_x[i] - 24;
		sobj[10 + i].w = 48;
		sobj[10 + i].var = V_PAD_L + i;
		heli_reset(i);
		funds[i] = 8;
		fundt[i] = 0;
		qlen[i] = 0;
	}
	sync_structs();
	occ_rebuild();
	for (i = 0; i < N_SOBJ; i++) {
		sobj[i].dirty = 1;
		sobj[i].drawn = -1;
		sobj[i].cell = (u8)(sobj[i].x >> 6);
	}
	fundint[LEFT] = 96;
	fundint[RIGHT] = d_fund[difficulty];
	status = 0;
	paused = 0;
	gtime = 0;
	camf = 0;
	camx = 0;
	pal_phase = 0xFF;
	blit_next = 0;
	blit_left = N_SOBJ;
	ps_tx = WORLD_W / 2;
	ground_sprites = 0;
	cmd_timer = 60;
	ps_state = PS_PATROL;
	ps_timer = 0;
	ps_miscd = 90;
}

static void debug_out(void)
{
	u8 i, n = 0;
	for (i = 0; i < MAX_UNITS; i++) if (units[i].type) n++;
	dbg[0] = status;
	dbg[1] = funds[0];
	dbg[2] = funds[1];
	dbg[3] = (u8)slow_frames; dbg[4] = (u8)(slow_frames >> 8);
	dbg[5] = (u8)loops; dbg[6] = (u8)(loops >> 8);
	dbg[7] = n;
	dbg[8] = (u8)heli[0].x; dbg[9] = (u8)(heli[0].x >> 8);
	dbg[10] = heli[0].alt;
	dbg[11] = heli[0].hp;
	dbg[12] = (u8)heli[1].x; dbg[13] = (u8)(heli[1].x >> 8);
	dbg[14] = heli[1].alt;
	dbg[15] = ps_state;
}

static void play(void)
{
	u8 ph, t;
	world_init();
	draw_field();
	hud_init();
	music_play(mus_battle_a, mus_battle_b, MUS_BATTLE_TEMPO);
	shake = 0;
	tick3 = 0;
	rng_s = ((u16)ticks << 8) | 0x5B;
	last_tick = ticks;
	slow_frames = 0;
	loops = 0;

	while (!status) {
		/* one tick = two VBlanks (30 Hz); count ticks that took longer */
		/* (50 Hz machines: every third tick is one VBlank, 30 Hz again) */
		ph = 2;
		if (pal && ++tick3 == 3) { tick3 = 0; ph = 1; }
		do { wait_vbl(); } while ((u8)(ticks - last_tick) < ph);
		t = ticks;
		if ((u8)(t - last_tick) > ph) slow_frames++;
		last_tick = t;
		loops++;
		frame++;

		flush_sprites();
		blit_pump();
		read_keys();
		if (PRESSED(2, K4_P)) paused ^= 1;
		if (PRESSED(4, K6_F1)) music_toggle();
		if (PRESSED(5, K7_ESC)) status = 3;	/* back to the title */
		if (shake) {		/* big explosion: jolt the display sideways */
			shake--;
			vdp_reg(!shake ? 0 : (shake & 1) ? 0x02 : 0x0E, 18);
		}
		if (!paused) {
			gtime++;
			player_input();
			pilot();
			heli_update(LEFT);
			heli_update(RIGHT);
			camera();
			blit_pump();
			units_move();
			/* slow decisions are spread over an 8-tick cycle */
			ph = frame & 7;
			if (units[ph].type) unit_think(&units[ph]);
			if (units[ph + 8].type) unit_think(&units[ph + 8]);
			if (ph < 4) { if (frame & 8) turret_think(ph); }
			else balloon_tick(ph - 4);
			if (ph == 5) occ_rebuild();
			else if (ph == 4) radar(0);
			else if (ph >= 6) radar(ph - 5);
			projectiles();
			economy();
			commander();
			for (ph = 0; ph < MAX_EXPL; ph++) if (expl[ph].t) expl[ph].t--;
			if (structs_changed) sync_structs();
		}
		build_sat();
		blit_pump();
		hud_step();
		if (!(frame & 7)) debug_out();
	}
}

static void wait_release(void)
{
	do { wait_vbl(); } while (key_row(8) & K8_SPACE);
}

static void title(void)
{
	u8 k;
	hide_sprites();
	fill(0, 0, 256, 212, 0);
	vdp_wait();
	txt_col = 0xDD;
	at(10, 24); print("IRON  CONVOY");
	txt_col = 0xCC;
	at(5, 40); print("GET A VAN TO THE ENEMY");
	at(5, 50); print("BASE TO WIN THE BATTLE");
	txt_col = 0xFF;
	at(3, 72); print("CURSOR  FLY THE HELICOPTER");
	at(3, 82); print("SPACE   GUN       Z  BOMB");
	at(3, 92); print("X  MISSILE   C  PARATROOPS");
	at(3, 108); print("BUY  T TANK $4   M AA $3");
	at(3, 118); print("     V VAN  $2   I INF $5");
	at(3, 128); print("     E ENGINEER $2");
	at(3, 142); print("LAND ON YOUR PAD TO REFUEL");
	at(3, 154); print("P PAUSE  F1 MUSIC  ESC QUIT");
	txt_col = 0xDD;
	at(4, 172); print("PRESS 1 EASY  2 NORMAL");
	at(4, 182); print("      3 HARD");
	music_play(mus_title_a, mus_title_b, MUS_TITLE_TEMPO);
	for (;;) {
		wait_vbl();
		read_keys();
		if (PRESSED(4, K6_F1)) music_toggle();
		k = key_row(0);
		if (k & 0x02) { difficulty = 0; break; }
		if (k & 0x04) { difficulty = 1; break; }
		if (k & 0x08) { difficulty = 2; break; }
	}
}

static void result(void)
{
	static const u8 win[] = {34, 8, 38, 8, 41, 8, 46, 24, 0};	/* A4 C#5 E5 A5 */
	static const u8 lose[] = {34, 12, 31, 12, 29, 12, 22, 30, 0};	/* A4 F#4 E4 A3 */
	u8 n;
	music_stop();
	vdp_reg(0, 18);
	if (status == 3) return;
	sn_t = 0;
	psg(10, 0);
	fill(48, 88, 160, 32, 0);
	vdp_wait();
	txt_col = status == 1 ? 0xAA : 0xBB;
	at(9, 96);
	print(status == 1 ? "MISSION COMPLETE" : " MISSION FAILED ");
	txt_col = 0xFF;
	at(11, 108);
	print("PRESS SPACE");
	jingle(status == 1 ? win : lose);
	for (n = 60; n; n--) wait_vbl();
	wait_release();
	do { wait_vbl(); } while (!(key_row(8) & K8_SPACE));
	wait_release();
}

void main(void)
{
	video_init();
	sound_init();
	for (;;) {
		title();
		play();
		result();
	}
}
