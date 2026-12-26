# openMSX smoke test for IRON CONVOY: start a normal game, fly, fight and buy
# units; saves screenshots and the debug block the game keeps at DF00h.
set out $::env(SMOKE_OUT)
set renderer SDL
set speed 800
proc shot {name} { global out; screenshot $out/$name.png }
proc key {row mask secs} {
    keymatrixdown $row $mask
    after time $secs "keymatrixup $row $mask"
}
proc state {} {
    set w {}
    foreach i {8 12} { lappend w [expr {[peek [expr {0xDF00 + $i}]] + 256 * [peek [expr {0xDF01 + $i}]]}] }
    set slow [expr {[peek 0xDF03] + 256 * [peek 0xDF04]}]
    set loops [expr {[peek 0xDF05] + 256 * [peek 0xDF06]}]
    return "status=[peek 0xDF00] funds=[peek 0xDF01]/[peek 0xDF02] units=[peek 0xDF07] heli=[lindex $w 0],[peek 0xDF0A] hp=[peek 0xDF0B] cpu_heli=[lindex $w 1],[peek 0xDF0E] ai=[peek 0xDF0F] slow=$slow/$loops"
}
set log [open $out/state.txt w]
proc note {t} { global log; puts $log "t=$t [state]"; flush $log }
after time 10 { shot 1-title ; key 0 0x04 0.3 }		;# 2 = normal
after time 11 { shot 2-start ; key 5 0x02 0.2 }		;# T = tank
after time 11.5 { key 8 0x20 1.5 }			;# up
after time 12 { key 8 0x80 9 ; key 8 0x01 9 }		;# right + gun
after time 13 { key 5 0x08 0.2 }			;# V = van
after time 14 { shot 3-fly ; note 14 }
after time 17 { key 5 0x80 0.2 ; shot 4-turret }	;# Z = bomb
after time 21 { shot 5-far ; note 21 }
after time 22 { key 8 0x10 12 }				;# fly back left
after time 30 { shot 6-back ; note 30 }
after time 34 { key 8 0x40 4 }				;# land
after time 40 { shot 7-landed ; note 40 }
after time 120 { shot 8-later ; note 120 ; close $log ; exit }
