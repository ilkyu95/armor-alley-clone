# openMSX smoke test: boot the ROM, start a game, move and fire, take
# screenshots and dump a few RAM variables (addresses from src/main.asm).
set out $::env(SMOKE_OUT)
set renderer SDL
set speed 800		;# throttle off would leave screenshots stale
proc shot {name} { global out; screenshot $out/$name.png }
after time 10   { shot 1-title }
after time 10.5 { keymatrixdown 8 0x01 }		;# space: start
after time 10.7 { keymatrixup 8 0x01 }
after time 11   { keymatrixdown 8 0x81 }		;# fire + right
after time 11.7 { keymatrixup 8 0x80 }
after time 13   { keymatrixdown 8 0x40 }		;# down
after time 13.4 { keymatrixup 8 0x40 }
foreach t {12 14 15 16 18} { after time $t "shot 2-play-$t" }
after time 18.1 { keymatrixup 8 0x01 }
after time 45   {
    shot 3-gameover
    set f [open $out/state.txt w]
    puts $f "psg_mixer=[format %02x [debug read {PSG regs} 7]] lives=[peek 0xC008] score=[format %02x%02x0 [peek 0xC00A] [peek 0xC009]]"
    close $f
    exit
}
