#ifndef HW_H
#define HW_H
#include <stdint.h>
typedef uint8_t u8;
typedef int8_t s8;
typedef uint16_t u16;
typedef int16_t s16;

extern volatile u8 ticks;
extern u16 txt_addr;
extern u8 txt_col;

extern s16 camx;
extern u8 sat[129];
extern u8 sat_n;
extern u8 want_kind[32];
extern u8 spr_top, spr_pat, spr_kind;

void spr(s16 wx);
void sat_units(void);
void sat_proj(void);
extern u8 pal;
extern u8 mus_tempo;
extern u8 mus_a[8], mus_b[8];
extern u16 sa_p;
extern s8 sa_d;
extern volatile u8 sa_t, sn_t;
#if TARGET == 3
extern u8 mus_c[8], mus_d[8];
extern u8 opll;
extern u16 sb_p;
extern s8 sb_d;
extern volatile u8 sb_t;
extern u8 vram_hi;
extern volatile u8 scr[3];
void fm_write(u8 reg, u8 value);
u8 fm_detect(void);
void keyi(void);
u8 vdp_id(void);
#endif

void wait_vbl(void);
void vdp_reg(u8 value, u8 reg);
void vdp_setwrt(u16 addr);
void vdp_write(const u8 *src, u16 count);
void vdp_fill(u8 value, u16 count);
void vdp_dot2(u8 value, u16 addr);
u8 vdp_busy(void);
void vdp_wait(void);
void vdp_cmd(const u8 *regs);
void vdp_pal4(u8 first, const u8 *data);
void vdp_pal16(u8 first, const u8 *data);
void putc(u8 ch);
u8 key_row(u8 row);
void psg(u8 reg, u8 value);
void slot_colour(u8 slot, u8 kind);
u8 joy_read(void);

__sfr __at 0x98 VDP_DATA;
#endif
