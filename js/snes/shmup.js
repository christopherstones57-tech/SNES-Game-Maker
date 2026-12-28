// Vertical shoot 'em up engine: emits a complete 65816 assembly program + data.

import {
  COMMON_DEFS, COMMON_INIT, COMMON_ROUTINES, COMMON_DATA,
  uploadVramSeq, uploadCgramSeq, buildInitTail, buildSfxRoutines, buildSfxData,
} from './common.js';
import { dataLines } from './encode.js';

export function buildShmupSource(project, asset) {
  const defs = `
.equ BG1SC_VALUE $20
.equ START_LIVES ${Math.max(1, Math.min(9, project.settings.lives | 0))}
.equ STAGE_END 1792
.equ STAGE_COUNT ${asset.stageCount}

; ---- Shmup direct page vars ----
.equ SH_X         $50
.equ SH_Y         $52
.equ SH_INV       $54
.equ SH_FIRE      $56
.equ STAGE_SCROLL $58
.equ WAVE_PTR     $5A
.equ SH_PX        $5C
.equ SH_PY        $5E
.equ CUR_ENT      $60
.equ CUR_PB       $62
.equ CUR_EB       $64
.equ BOSS_BX      $66
.equ BOSS_BY      $68
.equ BOSS_VX      $6A
.equ BOSS_VY      $6C
.equ ENT_ANIM     $AA
.equ ENT_END      $78
.equ TITLE_X      ${asset.centers.title}
.equ PROMPT_X     ${asset.centers.prompt}
.equ WIN_X        ${asset.centers.win}
.equ OVER_X       ${asset.centers.over}
.equ END_X        ${asset.centers.end}
`;

  const uploads = [
    uploadVramSeq('bg_tiles', 0x0000, asset.bgTiles.length),
    uploadVramSeq('spr_tiles', 0x4000, asset.sprTiles.length),
    uploadVramSeq('font_tiles', 0x5000, asset.fontTiles.length),
    uploadCgramSeq('pal_bg', 32, 0),
    uploadCgramSeq('pal_spr', 32, 128),
  ].join('\n');

  const src = `
; ===========================================================================
; SHOOT 'EM UP GAME ENGINE
; ===========================================================================
; The looping starfield needs no streaming, so the vblank hook is a no-op.
vblank_stream:
  rts

game_init:
  rep #$30
  lda #$0080
  sta OAM_PREV
  lda #$0000
  sta SCORE_B
  sta SCORE_B+2
  sta FRAME_W
  sta PAD_WARM
  sta PREV_W
  sta NEW_W
  sta STAGE_NUM
  lda #$000F
  sta BRIGHT
  lda #STATE_TITLE
  sta GAME_STATE
  jsr sfx_init
  jsr music_play
  jsr stage_upload
  jsr load_stage
  jsr build_oam
  rts

start_game:
  rep #$30
  lda #$0000
  sta SCORE_B
  sta SCORE_B+2
  sta FRAME_W
  sta STAGE_NUM
  jsr begin_blank
  jsr stage_upload
  jsr load_stage
  lda #STATE_PLAY
  sta GAME_STATE
  jsr end_blank
  rts

; Advance to the next stage, or show the final ending after the last one.
next_stage:
  rep #$30
  lda STAGE_NUM
  inc a
  sta STAGE_NUM
  cmp #STAGE_COUNT
  bcc ns2_more
  lda #STATE_END
  sta GAME_STATE
  rts
ns2_more:
  jsr begin_blank
  jsr stage_upload
  jsr load_stage
  lda #STATE_PLAY
  sta GAME_STATE
  jsr music_play
  jsr end_blank
  rts

; Upload the current stage's tilemap to VRAM and copy its wave table to WRAM.
; Must run with the screen blanked.
stage_upload:
  rep #$30
  lda STAGE_NUM
  asl a
  asl a
  tax
  sep #$20
  lda stage_dma_tbl,x
  sta DMA_SRC+2
  rep #$20
  ; BG tilemap -> VRAM $2000 (2048 bytes)
  lda stage_dma_tbl+2,x
  sta DMA_SRC
  lda #$0800
  sta DMA_LEN
  lda #$2000
  sta DMA_VRAM
  jsr upload_vram
  ; wave table -> WRAM STAGE_WORK (392 bytes)
  rep #$30
  lda STAGE_NUM
  asl a
  asl a
  tax
  lda stage_dma_tbl+2,x
  clc
  adc #$0800
  sta DMA_SRC
  lda #$0188
  sta DMA_LEN
  lda #STAGE_WORK
  sta TMP_W0
  jsr copy_to_wram
  rts

load_stage:
  rep #$30
  lda #START_LIVES
  cmp #$000A
  bcc shs_lives_ok
  lda #$0009
shs_lives_ok:
  sta HEALTH
  lda #$0000
  sta STAGE_SCROLL
  sta WAVE_PTR
  sta SH_INV
  sta SH_FIRE
  sta ENT_END
  ; clear entities (512 bytes)
  lda #$0000
  ldx #$0000
shs_zero_ent:
  sta ENT_BASE,x
  inx
  inx
  cpx #$0200
  bne shs_zero_ent
  ; clear player bullets (64 bytes)
  lda #$0000
  ldx #$0000
shs_zero_pb:
  sta PB_BASE,x
  inx
  inx
  cpx #$0040
  bne shs_zero_pb
  ; clear enemy bullets (128 bytes)
  lda #$0000
  ldx #$0000
shs_zero_eb:
  sta EB_BASE,x
  inx
  inx
  cpx #$0080
  bne shs_zero_eb
  ; starting ship position: 120px, 190px
  lda #$7800
  sta SH_X
  lda #$BE00
  sta SH_Y
  jsr update_player_px
  lda #$0000
  sta SCROLL_X
  sta SCROLL_Y
  rts

; The starfield must stream downward past the ship (which flies up the screen),
; so SCROLL_Y runs backwards through the repeating 256 px tile pattern.
scroll_starfield:
  rep #$20
  lda STAGE_SCROLL
  and #$00FF
  eor #$00FF
  inc a
  and #$00FF
  sta SCROLL_Y
  lda #$0000
  sta SCROLL_X
  rts

update_player_px:
  rep #$20
  lda SH_X
  xba
  and #$00FF
  sta SH_PX
  lda SH_Y
  xba
  and #$00FF
  sta SH_PY
  rts

; ---------------------------------------------------------------------------
; Player ship
; ---------------------------------------------------------------------------
move_ship:
  rep #$20
  lda JOY_W
  and #PAD_LEFT
  beq ms_chk_right
  lda SH_X
  cmp #$0980
  bcc ms_left_clamp
  sec
  sbc #$0180
  sta SH_X
  bra ms_chk_right
ms_left_clamp:
  lda #$0800
  sta SH_X
ms_chk_right:
  lda JOY_W
  and #PAD_RIGHT
  beq ms_chk_up
  lda SH_X
  cmp #$E680
  bcs ms_right_clamp
  clc
  adc #$0180
  sta SH_X
  bra ms_chk_up
ms_right_clamp:
  lda #$E800
  sta SH_X
ms_chk_up:
  lda JOY_W
  and #PAD_UP
  beq ms_chk_down
  lda SH_Y
  cmp #$1980
  bcc ms_up_clamp
  sec
  sbc #$0180
  sta SH_Y
  bra ms_chk_down
ms_up_clamp:
  lda #$1800
  sta SH_Y
ms_chk_down:
  lda JOY_W
  and #PAD_DOWN
  beq ms_done
  lda SH_Y
  cmp #$C680
  bcs ms_down_clamp
  clc
  adc #$0180
  sta SH_Y
  bra ms_done
ms_down_clamp:
  lda #$C800
  sta SH_Y
ms_done:
  rts

spawn_player_bullet:
  rep #$30
  ldy #$0000
spb_find:
  lda PB_BASE+4,y
  beq spb_free
  tya
  clc
  adc #$0008
  tay
  cpy #$0040
  bne spb_find
  rts
spb_free:
  lda SH_X
  clc
  adc #$0400
  sta PB_BASE,y
  lda SH_Y
  sta PB_BASE+2,y
  lda #$0001
  sta PB_BASE+4,y
  rts

sh_hurt_player:
  rep #$20
  lda SH_INV
  bne shp_done
  lda HEALTH
  dec a
  sta HEALTH
  bne shp_alive
  lda #STATE_OVER
  sta GAME_STATE
  jsr music_fade
  lda #$0000
  sta TMP_W0
  ldx #$0000
shp_clear_eb_dead:
  sta EB_BASE+6,x
  inx
  inx
  inx
  inx
  inx
  inx
  inx
  inx
  cpx #$0080
  bne shp_clear_eb_dead
  rts
shp_alive:
  lda #$005A
  sta SH_INV
  lda #$0000
  ldx #$0000
shp_clear_eb:
  sta EB_BASE+6,x
  inx
  inx
  inx
  inx
  inx
  inx
  inx
  inx
  cpx #$0080
  bne shp_clear_eb
shp_done:
  rts

; ---------------------------------------------------------------------------
; Wave spawning and enemy behaviour
; ---------------------------------------------------------------------------
spawn_wave_one:
  rep #$30
  ldx WAVE_PTR
  lda STAGE_WORK,x
  and #$00FF
  bne swo_has_wave
  brl swo_done
swo_has_wave:
  lda STAGE_SCROLL
  cmp STAGE_WORK+4,x
  bcs swo_triggered
  brl swo_done
swo_triggered:
  ldy #$0000
swo_find:
  lda ENT_BASE,y
  and #$00FF
  beq swo_free
  tya
  clc
  adc #$0010
  tay
  cpy #$0200
  bne swo_find
  rts
swo_free:
  tya
  clc
  adc #$0010
  cmp ENT_END
  bcc swo_hi_ok
  sta ENT_END
swo_hi_ok:
  lda STAGE_WORK,x
  and #$00FF
  sta TMP_FLAG
  sta ENT_BASE,y
  lda STAGE_WORK+2,x
  xba
  sta ENT_BASE+2,y
  lda #$0000
  sta ENT_BASE+4,y
  sta ENT_BASE+12,y
  sta ENT_BASE+14,y
  lda TMP_FLAG
  cmp #$0002
  bne swo_vx_zero
  lda #$00C0
  sta ENT_BASE+6,y
  bra swo_motion
swo_vx_zero:
  lda #$0000
  sta ENT_BASE+6,y
swo_motion:
  lda #$0140
  sta ENT_BASE+8,y
  lda #$0001
  sta ENT_BASE+10,y
  lda TMP_FLAG
  cmp #$0001
  bne swo_not1
  brl swo_advance
swo_not1:
  cmp #$0002
  beq swo_weaver
  cmp #$0003
  beq swo_tank
  cmp #$0004
  beq swo_asteroid
  cmp #$0006
  beq swo_boss
  cmp #$0007
  bcc swo_slow
  lda #$0140            ; custom enemies fly straight down at Scout speed
  sta ENT_BASE+8,y
  brl swo_advance
swo_slow:
  lda #$0099
  sta ENT_BASE+8,y
  bra swo_advance
swo_weaver:
  lda #$00E6
  sta ENT_BASE+8,y
  bra swo_advance
swo_tank:
  lda #$0066
  sta ENT_BASE+8,y
  lda #$0005
  sta ENT_BASE+10,y
  lda #$0028
  sta ENT_BASE+12,y
  bra swo_advance
swo_asteroid:
  lda #$00CC
  sta ENT_BASE+8,y
  lda #$0003
  sta ENT_BASE+10,y
  bra swo_advance
swo_boss:
  ; 48 px wide boss centred on the marker column, clamped on screen
  lda STAGE_WORK+2,x
  sec
  sbc #$0010
  bcc swo_boss_min
  cmp #$0008
  bcc swo_boss_min
  cmp #$00C9
  bcc swo_boss_x
  lda #$00C8
  bra swo_boss_x
swo_boss_min:
  lda #$0008
swo_boss_x:
  xba
  sta ENT_BASE+2,y
  lda #$0000
  sta ENT_BASE+4,y
  lda #$00C0
  sta ENT_BASE+6,y
  lda #$0100
  sta ENT_BASE+8,y
  lda #$0030
  sta ENT_BASE+10,y
  lda #$0000
  sta ENT_BASE+12,y
  sta ENT_BASE+14,y
swo_advance:
  lda WAVE_PTR
  clc
  adc #$0008
  sta WAVE_PTR
swo_done:
  rts

entity_move_y:
  lda ENT_BASE+4,x
  clc
  adc ENT_BASE+8,x
  sta ENT_BASE+4,x
  rts

emw_flip:
  lda ENT_BASE+6,x
  eor #$FFFF
  inc a
  sta ENT_BASE+6,x
  rts

entity_move_weaver:
  lda ENT_BASE+6,x
  bmi emw_move_left
  ; moving right
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  bcs emw_hit_right
  cmp #$F000
  bcs emw_hit_right
  sta ENT_BASE+2,x
  bra emw_x_done
emw_move_left:
  ; moving left: carry clear means the subtraction went below zero
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  bcc emw_hit_left
  sta ENT_BASE+2,x
  bra emw_x_done
emw_hit_left:
  lda #$0000
  sta ENT_BASE+2,x
  jsr emw_flip
  bra emw_x_done
emw_hit_right:
  lda #$F000
  sta ENT_BASE+2,x
  jsr emw_flip
emw_x_done:
  lda ENT_BASE+12,x
  inc a
  cmp #$0024
  bcc emw_timer_ok
  lda #$0000
  sta ENT_BASE+12,x
  jsr emw_flip
  bra emw_move_down
emw_timer_ok:
  sta ENT_BASE+12,x
emw_move_down:
  jmp entity_move_y

spawn_enemy_bullet:
  rep #$30
  stx CUR_ENT
  ldy #$0000
seb_find:
  lda EB_BASE+6,y
  beq seb_free
  tya
  clc
  adc #$0008
  tay
  cpy #$0080
  bne seb_find
  rts
seb_free:
  ldx CUR_ENT
  lda ENT_BASE+2,x
  clc
  adc #$0400
  sta EB_BASE,y
  lda ENT_BASE+4,x
  clc
  adc #$0400
  sta EB_BASE+2,y
  lda ENT_BASE+2,x
  xba
  and #$00FF
  sta TMP_W0
  lda SH_PX
  sec
  sbc TMP_W0
  sta TMP_W1
  asl a
  clc
  adc TMP_W1
  sta EB_BASE+4,y
  lda #$0180
  sta EB_BASE+6,y
  rts

entity_move_tank:
  jsr entity_move_y
  lda ENT_BASE+12,x
  inc a
  cmp #$0046
  bcc emt_store
  lda #$0000
  sta ENT_BASE+12,x
  jsr spawn_enemy_bullet
  rts
emt_store:
  sta ENT_BASE+12,x
  rts

; ---------------------------------------------------------------------------
; Boss
; ---------------------------------------------------------------------------
; Raw enemy bullet spawn: BOSS_BX/BY = position (8.8), BOSS_VX/VY = velocity.
spawn_bullet_raw:
  rep #$30
  phx
  phy
  ldy #$0000
sbr_find:
  lda EB_BASE+6,y
  beq sbr_free
  tya
  clc
  adc #$0008
  tay
  cpy #$0080
  bne sbr_find
  ply
  plx
  rts
sbr_free:
  lda BOSS_BX
  sta EB_BASE,y
  lda BOSS_BY
  sta EB_BASE+2,y
  lda BOSS_VX
  sta EB_BASE+4,y
  lda BOSS_VY
  sta EB_BASE+6,y
  ply
  plx
  rts

; Aimed bullet from the origin already loaded into BOSS_BX/BY.
spawn_bullet_aimed:
  rep #$20
  lda BOSS_BX
  xba
  and #$00FF
  sta TMP_W0
  lda SH_PX
  sec
  sbc TMP_W0
  sta TMP_W1
  asl a
  clc
  adc TMP_W1
  sta BOSS_VX
  lda #$0180
  sta BOSS_VY
  jmp spawn_bullet_raw

; Pattern 0: aimed volley from both pods and the core.
boss_fire_aimed:
  rep #$30
  lda ENT_BASE+2,x
  clc
  adc #$0800
  sta BOSS_BX
  lda ENT_BASE+4,x
  clc
  adc #$1C00
  sta BOSS_BY
  jsr spawn_bullet_aimed
  lda ENT_BASE+2,x
  clc
  adc #$1800
  sta BOSS_BX
  lda ENT_BASE+4,x
  clc
  adc #$1400
  sta BOSS_BY
  jsr spawn_bullet_aimed
  lda ENT_BASE+2,x
  clc
  adc #$2800
  sta BOSS_BX
  lda ENT_BASE+4,x
  clc
  adc #$1C00
  sta BOSS_BY
  jsr spawn_bullet_aimed
  rts

; Pattern 1: five-way fan from the core.
boss_fire_fan:
  rep #$30
  lda ENT_BASE+2,x
  clc
  adc #$1800
  sta BOSS_BX
  lda ENT_BASE+4,x
  clc
  adc #$1400
  sta BOSS_BY
  lda #$0150
  sta BOSS_VY
  lda #$FE00
  sta BOSS_VX
  jsr spawn_bullet_raw
  lda #$FF00
  sta BOSS_VX
  jsr spawn_bullet_raw
  lda #$0000
  sta BOSS_VX
  jsr spawn_bullet_raw
  lda #$0100
  sta BOSS_VX
  jsr spawn_bullet_raw
  lda #$0200
  sta BOSS_VX
  jsr spawn_bullet_raw
  rts

; Pattern 2: crossing pod volleys plus a fast centre shot.
boss_fire_cross:
  rep #$30
  lda ENT_BASE+2,x
  clc
  adc #$0800
  sta BOSS_BX
  lda ENT_BASE+4,x
  clc
  adc #$1C00
  sta BOSS_BY
  lda #$FE00
  sta BOSS_VX
  lda #$0120
  sta BOSS_VY
  jsr spawn_bullet_raw
  lda #$00C0
  sta BOSS_VX
  lda #$0180
  sta BOSS_VY
  jsr spawn_bullet_raw
  lda ENT_BASE+2,x
  clc
  adc #$2800
  sta BOSS_BX
  lda ENT_BASE+4,x
  clc
  adc #$1C00
  sta BOSS_BY
  lda #$0200
  sta BOSS_VX
  lda #$0120
  sta BOSS_VY
  jsr spawn_bullet_raw
  lda #$FF40
  sta BOSS_VX
  lda #$0180
  sta BOSS_VY
  jsr spawn_bullet_raw
  lda ENT_BASE+2,x
  clc
  adc #$1800
  sta BOSS_BX
  lda ENT_BASE+4,x
  clc
  adc #$1400
  sta BOSS_BY
  lda #$0000
  sta BOSS_VX
  lda #$0280
  sta BOSS_VY
  jsr spawn_bullet_raw
  rts

; Boss body (48x32) overlap with the ship: A16 = 1 when touching.
boss_touch_player:
  rep #$20
  lda ENT_BASE+2,x
  xba
  and #$00FF
  clc
  adc #$0010
  sec
  sbc SH_PX
  bcs btp_x_pos
  eor #$FFFF
  inc a
btp_x_pos:
  cmp #$001E
  bcs btp_no
  lda ENT_BASE+4,x
  xba
  and #$00FF
  clc
  adc #$0008
  sec
  sbc SH_PY
  bcs btp_y_pos
  eor #$FFFF
  inc a
btp_y_pos:
  cmp #$0018
  bcs btp_no
  lda #$0001
  rts
btp_no:
  lda #$0000
  rts

update_boss:
  rep #$30
  ; descend from the top to the hover line (24 px)
  lda ENT_BASE+8,x
  beq ub_hover
  lda ENT_BASE+4,x
  clc
  adc ENT_BASE+8,x
  sta ENT_BASE+4,x
  cmp #$1800
  bcs ub_reached
  brl ub_touch
ub_reached:
  lda #$1800
  sta ENT_BASE+4,x
  lda #$0000
  sta ENT_BASE+8,x
  bra ub_attack
ub_hover:
  ; sweep left and right between x = 8 and x = 200
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  cmp #$0800
  bcs ub_chk_r
  lda #$0800
  sta ENT_BASE+2,x
  lda ENT_BASE+6,x
  eor #$FFFF
  inc a
  sta ENT_BASE+6,x
  bra ub_attack
ub_chk_r:
  cmp #$C800
  bcc ub_store_x
  lda #$C800
  sta ENT_BASE+2,x
  lda ENT_BASE+6,x
  eor #$FFFF
  inc a
  sta ENT_BASE+6,x
  bra ub_attack
ub_store_x:
  sta ENT_BASE+2,x
ub_attack:
  lda ENT_BASE+12,x
  inc a
  cmp #$0036
  bcc ub_store_tmr
  lda #$0000
  sta ENT_BASE+12,x
  lda ENT_BASE+14,x
  beq ub_pat0
  cmp #$0001
  beq ub_pat1
  jsr boss_fire_cross
  lda #$0000
  sta ENT_BASE+14,x
  bra ub_touch
ub_pat0:
  jsr boss_fire_aimed
  lda #$0001
  sta ENT_BASE+14,x
  bra ub_touch
ub_pat1:
  jsr boss_fire_fan
  lda #$0002
  sta ENT_BASE+14,x
  bra ub_touch
ub_store_tmr:
  sta ENT_BASE+12,x
ub_touch:
  jsr boss_touch_player
  beq ub_done
  jsr sh_hurt_player
ub_done:
  rts

; ---------------------------------------------------------------------------
; Collision helpers (fixed-point 8.8)
; ---------------------------------------------------------------------------
; ent_touch_player_sh: X = entity offset -> A16 = 1 when overlapping the ship.
ent_touch_player_sh:
  rep #$20
  lda ENT_BASE+2,x
  xba
  and #$00FF
  sta TMP_W0
  lda ENT_BASE+4,x
  xba
  and #$00FF
  sta TMP_W1
  lda TMP_W0
  sec
  sbc SH_PX
  cmp #$000C
  bcc etps_x_ok
  lda SH_PX
  sec
  sbc TMP_W0
  cmp #$000C
  bcs etps_no
etps_x_ok:
  lda TMP_W1
  sec
  sbc SH_PY
  cmp #$000C
  bcc etps_y_ok
  lda SH_PY
  sec
  sbc TMP_W1
  cmp #$000C
  bcs etps_no
etps_y_ok:
  lda #$0001
  rts
etps_no:
  lda #$0000
  rts

; eb_hits_player: X = enemy bullet offset -> A16 = 1 when hitting the ship.
eb_hits_player:
  rep #$20
  lda EB_BASE,x
  clc
  adc #$0400
  sta TMP_W0
  lda SH_X
  clc
  adc #$0800
  sta TMP_W1
  lda TMP_W0
  sec
  sbc TMP_W1
  cmp #$0600
  bcc ebhp_x_ok
  lda TMP_W1
  sec
  sbc TMP_W0
  cmp #$0600
  bcs ebhp_no
ebhp_x_ok:
  lda EB_BASE+2,x
  clc
  adc #$0400
  sta TMP_W0
  lda SH_Y
  clc
  adc #$0800
  sta TMP_W1
  lda TMP_W0
  sec
  sbc TMP_W1
  cmp #$0600
  bcc ebhp_y_ok
  lda TMP_W1
  sec
  sbc TMP_W0
  cmp #$0600
  bcs ebhp_no
ebhp_y_ok:
  lda #$0001
  rts
ebhp_no:
  lda #$0000
  rts

; pb_hits_entity: X = entity offset, CUR_PB = bullet offset -> A16 = 1 on hit.
pb_hits_entity:
  rep #$20
  lda ENT_BASE,x
  and #$00FF
  cmp #$0006
  beq pbh_boss
  ldy CUR_PB
  lda PB_BASE,y
  clc
  adc #$0400
  sta TMP_W0
  lda ENT_BASE+2,x
  clc
  adc #$0800
  sta TMP_W1
  lda TMP_W0
  sec
  sbc TMP_W1
  cmp #$0A00
  bcc pbh_x_ok
  lda TMP_W1
  sec
  sbc TMP_W0
  cmp #$0A00
  bcs pbh_no
pbh_x_ok:
  lda PB_BASE+2,y
  clc
  adc #$0400
  sta TMP_W0
  lda ENT_BASE+4,x
  clc
  adc #$0800
  sta TMP_W1
  lda TMP_W0
  sec
  sbc TMP_W1
  cmp #$0C00
  bcc pbh_y_ok
  lda TMP_W1
  sec
  sbc TMP_W0
  cmp #$0C00
  bcs pbh_no
pbh_y_ok:
  lda #$0001
  rts
pbh_no:
  lda #$0000
  rts
pbh_boss:
  ; the boss is 48x32: hit anywhere on its body
  ldy CUR_PB
  lda PB_BASE,y
  clc
  adc #$0400
  sta TMP_W0
  lda ENT_BASE+2,x
  clc
  adc #$1800
  sta TMP_W1
  lda TMP_W0
  sec
  sbc TMP_W1
  cmp #$1C00
  bcc pbhb_x_ok
  lda TMP_W1
  sec
  sbc TMP_W0
  cmp #$1C00
  bcs pbhb_no
pbhb_x_ok:
  lda PB_BASE+2,y
  clc
  adc #$0400
  sta TMP_W0
  lda ENT_BASE+4,x
  clc
  adc #$1000
  sta TMP_W1
  lda TMP_W0
  sec
  sbc TMP_W1
  cmp #$1400
  bcc pbhb_y_ok
  lda TMP_W1
  sec
  sbc TMP_W0
  cmp #$1400
  bcs pbhb_no
pbhb_y_ok:
  lda #$0001
  rts
pbhb_no:
  lda #$0000
  rts

; damage_entity: X = entity offset. Applies one hit and awards score on kill.
damage_entity:
  rep #$30
  lda ENT_BASE+10,x
  dec a
  sta ENT_BASE+10,x
  bne de_done
  lda ENT_BASE,x
  and #$00FF
  sta TMP_TILE
  lda #$0000
  sta ENT_BASE,x
  lda TMP_TILE
  cmp #$0001
  bne de_not1
  lda #$0100
  bra de_score
de_not1:
  cmp #$0002
  bne de_not2
  lda #$0150
  bra de_score
de_not2:
  cmp #$0003
  bne de_not3
  lda #$0300
  bra de_score
de_not3:
  cmp #$0004
  bne de_not4
  lda #$0050
  bra de_score
de_not4:
  cmp #$0006
  bne de_not6
  lda #$5000
  bra de_score
de_not6:
  cmp #$0007
  bcc de_default
  lda #$0100            ; custom enemies: 100 points
  bra de_score
de_default:
  lda #$0500
de_score:
  jsr add_score
de_done:
  rts

; ---------------------------------------------------------------------------
; Bullets
; ---------------------------------------------------------------------------
update_one_pb:
  rep #$30
  lda PB_BASE+2,x
  sec
  sbc #$0500
  bcc opb_kill
  sta PB_BASE+2,x
  ldx #$0000
opb_ent_loop:
  cpx ENT_END
  beq opb_ent_done
  stx CUR_ENT
  lda ENT_BASE,x
  and #$00FF
  beq opb_ent_next
  jsr pb_hits_entity
  beq opb_ent_next
  ldy CUR_PB
  lda #$0000
  sta PB_BASE+4,y
  lda #SFX_HIT
  jsr sfx_play
  ldx CUR_ENT
  jsr damage_entity
  rts
opb_ent_next:
  ldx CUR_ENT
  txa
  clc
  adc #$0010
  tax
  bra opb_ent_loop
opb_ent_done:
  rts
opb_kill:
  ldx CUR_PB
  lda #$0000
  sta PB_BASE+4,x
  rts

player_bullets_update:
  rep #$30
  lda #$0000
  sta CUR_PB
pbu_loop:
  ldx CUR_PB
  lda PB_BASE+4,x
  beq pbu_next
  jsr update_one_pb
pbu_next:
  lda CUR_PB
  clc
  adc #$0008
  sta CUR_PB
  cmp #$0040
  bne pbu_loop
  rts

update_one_eb:
  rep #$30
  ; horizontal step with proper 16-bit bounds checks
  lda EB_BASE+4,x
  beq eob_x_done
  bmi eob_x_left
  lda EB_BASE,x
  clc
  adc EB_BASE+4,x
  bcs eob_kill
  sta EB_BASE,x
  bra eob_x_done
eob_x_left:
  lda EB_BASE,x
  clc
  adc EB_BASE+4,x
  bcc eob_kill
  sta EB_BASE,x
eob_x_done:
  lda EB_BASE+2,x
  clc
  adc EB_BASE+6,x
  bcs eob_kill
  cmp #$E000
  bcs eob_kill
  sta EB_BASE+2,x
  lda SH_INV
  bne eob_done
  jsr eb_hits_player
  beq eob_done
  jsr sh_hurt_player
  rts
eob_kill:
  lda #$0000
  sta EB_BASE+6,x
eob_done:
  rts

enemy_bullets_update:
  rep #$30
  lda #$0000
  sta CUR_EB
ebu_loop:
  ldx CUR_EB
  lda EB_BASE+6,x
  beq ebu_next
  jsr update_one_eb
ebu_next:
  lda CUR_EB
  clc
  adc #$0008
  sta CUR_EB
  cmp #$0080
  bne ebu_loop
  rts

; ---------------------------------------------------------------------------
; Enemies
; ---------------------------------------------------------------------------
update_one_enemy:
  rep #$30
  lda ENT_BASE,x
  and #$00FF
  sta TMP_FLAG
  cmp #$0002
  beq uoe2_weaver
  cmp #$0003
  beq uoe2_tank
  cmp #$0005
  beq uoe2_powerup
  cmp #$0006
  beq uoe2_boss
  jsr entity_move_y
  bra uoe2_after_move
uoe2_boss:
  jsr update_boss
  rts
uoe2_weaver:
  jsr entity_move_weaver
  bra uoe2_after_move
uoe2_tank:
  jsr entity_move_tank
  bra uoe2_after_move
uoe2_powerup:
  jsr entity_move_y
uoe2_after_move:
  ldx CUR_ENT
  lda ENT_BASE+4,x
  cmp #$F000
  bcs uoe2_offscreen
  jsr ent_touch_player_sh
  beq uoe2_done
  lda TMP_FLAG
  cmp #$0005
  beq uoe2_collect
  lda #$0000
  sta ENT_BASE,x
  jsr sh_hurt_player
  rts
uoe2_collect:
  lda #$0000
  sta ENT_BASE,x
  lda #$0500
  jsr add_score
  lda HEALTH
  cmp #$0009
  bcs uoe2_done
  inc a
  sta HEALTH
  rts
uoe2_offscreen:
  lda #$0000
  sta ENT_BASE,x
uoe2_done:
  rts

update_entities_sh:
  rep #$30
  ldx #$0000
  cpx ENT_END
  bne ues_loop
  rts
ues_loop:
  stx CUR_ENT
  lda ENT_BASE,x
  and #$00FF
  beq ues_next
  jsr update_one_enemy
  ldx CUR_ENT
ues_next:
  txa
  clc
  adc #$0010
  tax
  cpx ENT_END
  bne ues_loop
  rts

count_enemies:
  rep #$30
  lda #$0000
  sta TMP_W0
  ldx #$0000
  cpx ENT_END
  beq ce_done
ce_loop:
  lda ENT_BASE,x
  and #$00FF
  beq ce_next
  cmp #$0005
  beq ce_next
  inc TMP_W0
ce_next:
  txa
  clc
  adc #$0010
  tax
  cpx ENT_END
  bne ce_loop
ce_done:
  lda TMP_W0
  rts

; ---------------------------------------------------------------------------
; Frame update
; ---------------------------------------------------------------------------
game_update:
  rep #$30
  inc FRAME_W
  lda SH_INV
  beq gu_no_inv
  dec SH_INV
gu_no_inv:
  lda GAME_STATE
  cmp #STATE_PLAY
  bne gu_other
  brl update_playing
gu_other:
  ; title / win / game over / ending: keep the starfield drifting
  lda STAGE_SCROLL
  inc a
  sta STAGE_SCROLL
  jsr scroll_starfield
  lda NEW_W
  and #$9080
  beq gu_done
  lda GAME_STATE
  cmp #STATE_WIN
  beq gu_next
  cmp #STATE_TITLE
  beq gu_restart
  jsr start_game
  jsr music_play
  rts
gu_restart:
  jsr start_game
  rts
gu_next:
  jsr next_stage
gu_done:
  rts

update_playing:
  rep #$30
  lda STAGE_SCROLL
  inc a
  sta STAGE_SCROLL
  jsr scroll_starfield
  jsr move_ship
  jsr update_player_px
  lda SH_FIRE
  beq up_fire_now
  dec a
  sta SH_FIRE
  bra up_fired
up_fire_now:
  jsr spawn_player_bullet
  lda #$0008
  sta SH_FIRE
  lda #SFX_SHOT
  jsr sfx_play
up_fired:
  jsr spawn_wave_one
  jsr player_bullets_update
  jsr enemy_bullets_update
  jsr update_entities_sh
  lda STAGE_SCROLL
  cmp #STAGE_END
  bcc up_done
  ldx WAVE_PTR
  lda STAGE_WORK,x
  and #$00FF
  bne up_done
  jsr count_enemies
  cmp #$0000
  bne up_done
  lda #$5000
  jsr add_score
  lda #SFX_CLEAR
  jsr sfx_play
  lda #STATE_WIN
  sta GAME_STATE
  jsr music_fade
up_done:
  rts

; ---------------------------------------------------------------------------
; OAM construction
; ---------------------------------------------------------------------------
draw_ship_sh:
  rep #$30
  lda GAME_STATE
  cmp #STATE_OVER
  beq dss_hidden
  lda SH_INV
  beq dss_visible
  lda FRAME_W
  and #$0002
  bne dss_hidden
dss_visible:
  lda SH_PX
  sta SPR_X
  lda SH_PY
  sta SPR_Y
  lda #$0000
  sta SPR_TILE
  lda #$0030            ; OAM priority 3 so sprites draw in front of BG1
  sta SPR_ATTR
  jsr add_spr16
  rep #$20
dss_hidden:
  rts

draw_world_sh:
  rep #$30
  ; Custom enemy sprites cycle frame 0-1-2-1 every 16 frames.
  lda FRAME_W
  lsr a
  lsr a
  lsr a
  lsr a
  and #$0003
  tax
  sep #$20
  lda anim3_tbl,x
  sta ENT_ANIM
  rep #$20
  jsr draw_ship_sh
  ; enemies
  ldx #$0000
  cpx ENT_END
  bne dws_ent_loop
  brl dws_ent_done
dws_ent_loop:
  lda ENT_BASE,x
  and #$00FF
  beq dws_ent_next
  cmp #$0006
  beq dws_ent_boss
  lda ENT_BASE+2,x
  xba
  and #$00FF
  sta SPR_X
  lda ENT_BASE+4,x
  xba
  and #$00FF
  sta SPR_Y
  sep #$20
  lda ENT_BASE,x
  tay
  lda ent_spr_tbl_sh,y
  sta TMP_W2
  lda ENT_BASE,x
  cmp #$0007
  bcc dws_ent_frame_ok
  lda TMP_W2
  clc
  adc ENT_ANIM
  sta TMP_W2
dws_ent_frame_ok:
  lda TMP_W2
  tay
  lda spr_tile_tbl,y
  sta SPR_TILE
  rep #$20
  lda #$0030            ; OAM priority 3 so sprites draw in front of BG1
  sta SPR_ATTR
  jsr add_spr16
  rep #$20
  bra dws_ent_next
dws_ent_boss:
  jsr draw_boss_parts
  rep #$20
dws_ent_next:
  txa
  clc
  adc #$0010
  tax
  cpx ENT_END
  beq dws_ent_done
  brl dws_ent_loop
dws_ent_done:
  ; player bullets (8x8, second tile table, tile 50)
  ldx #$0000
dws_pb_loop:
  lda PB_BASE+4,x
  beq dws_pb_next
  lda PB_BASE,x
  xba
  and #$00FF
  sta SPR_X
  lda PB_BASE+2,x
  xba
  and #$00FF
  sta SPR_Y
  lda #$0032
  sta SPR_TILE
  lda #$0031            ; priority 3, font page bit
  sta SPR_ATTR
  jsr add_spr8
  rep #$20
dws_pb_next:
  txa
  clc
  adc #$0008
  tax
  cpx #$0040
  bne dws_pb_loop
  ; enemy bullets (8x8, second tile table, tile 51)
  ldx #$0000
dws_eb_loop:
  lda EB_BASE+6,x
  beq dws_eb_next
  lda EB_BASE,x
  xba
  and #$00FF
  sta SPR_X
  lda EB_BASE+2,x
  xba
  and #$00FF
  sta SPR_Y
  lda #$0033
  sta SPR_TILE
  lda #$0031            ; priority 3, font page bit
  sta SPR_ATTR
  jsr add_spr8
  rep #$20
dws_eb_next:
  txa
  clc
  adc #$0008
  tax
  cpx #$0080
  bne dws_eb_loop
  rts

; Draw the 48x32 multi-part boss: core, mirrored wings and two cannon pods.
draw_boss_parts:
  rep #$30
  lda ENT_BASE+2,x
  xba
  and #$00FF
  sta TMP_W0
  lda ENT_BASE+4,x
  xba
  and #$00FF
  sta TMP_W1
  lda spr_tile_tbl+6
  and #$00FF
  sta TMP_W2
  lda spr_tile_tbl+7
  and #$00FF
  sta TMP_W3
  lda spr_tile_tbl+8
  and #$00FF
  sta TMP_W4
  ; left wing (flipped)
  lda TMP_W0
  sta SPR_X
  lda TMP_W1
  sta SPR_Y
  lda TMP_W3
  sta SPR_TILE
  lda #$0070
  sta SPR_ATTR
  jsr add_spr16
  ; core
  lda TMP_W0
  clc
  adc #$0010
  sta SPR_X
  lda TMP_W1
  sta SPR_Y
  lda TMP_W2
  sta SPR_TILE
  lda #$0030
  sta SPR_ATTR
  jsr add_spr16
  ; right wing
  lda TMP_W0
  clc
  adc #$0020
  sta SPR_X
  lda TMP_W1
  sta SPR_Y
  lda TMP_W3
  sta SPR_TILE
  lda #$0030
  sta SPR_ATTR
  jsr add_spr16
  ; left pod (flipped)
  lda TMP_W0
  sta SPR_X
  lda TMP_W1
  clc
  adc #$0010
  sta SPR_Y
  lda TMP_W4
  sta SPR_TILE
  lda #$0070
  sta SPR_ATTR
  jsr add_spr16
  ; right pod
  lda TMP_W0
  clc
  adc #$0020
  sta SPR_X
  lda TMP_W1
  clc
  adc #$0010
  sta SPR_Y
  lda TMP_W4
  sta SPR_TILE
  lda #$0030
  sta SPR_ATTR
  jsr add_spr16
  rep #$20
  rts

; Boss health bar: 12 segments at the top centre while the boss is alive.
draw_boss_bar:
  rep #$30
  lda GAME_STATE
  cmp #STATE_PLAY
  bne dbb_done
  ldx #$0000
dbb_find:
  cpx ENT_END
  beq dbb_missing
  lda ENT_BASE,x
  and #$00FF
  cmp #$0006
  beq dbb_found
  txa
  clc
  adc #$0010
  tax
  bra dbb_find
dbb_missing:
  rts
dbb_found:
  lda ENT_BASE+10,x
  lsr a
  lsr a
  sta TMP_W0
  lda #$0050
  sta SPR_X
  lda #$0008
  sta SPR_Y
  ldy #$0000
dbb_loop:
  lda TMP_W0
  beq dbb_empty
  dec a
  sta TMP_W0
  lda #52
  bra dbb_tile
dbb_empty:
  lda #53
dbb_tile:
  sta SPR_TILE
  lda #$0031
  sta SPR_ATTR
  jsr add_spr8
  rep #$30
  iny
  cpy #$000C
  bne dbb_loop
dbb_done:
  rts

draw_title_text:
  rep #$30
  lda #msg_title
  sta TXT_PTR
  lda #TITLE_X
  sta TXT_X
  lda #$0034
  sta TXT_Y
  jsr draw_text
  rep #$20
  lda #msg_press
  sta TXT_PTR
  lda #PROMPT_X
  sta TXT_X
  lda #$007C
  sta TXT_Y
  jsr draw_text
  rep #$20
  rts

build_oam:
  rep #$30
  jsr oam_begin
  jsr build_oam_draw
  jsr oam_trim
  rts
build_oam_draw:
  rep #$30
  lda GAME_STATE
  cmp #STATE_TITLE
  bne bo2_not_title
  brl bo2_title
bo2_not_title:
  cmp #STATE_WIN
  bne bo2_not_win
  brl bo2_win
bo2_not_win:
  cmp #STATE_END
  bne bo2_not_end
  brl bo2_end
bo2_not_end:
  cmp #STATE_OVER
  bne bo2_not_over
  brl bo2_over
bo2_not_over:
  jsr draw_hud
  jsr draw_boss_bar
  jsr draw_world_sh
  rep #$20
  rts
bo2_title:
  jsr draw_world_sh
  jsr draw_title_text
  rts
bo2_win:
  jsr draw_hud
  jsr draw_world_sh
  rep #$20
  lda #msg_win
  sta TXT_PTR
  lda #WIN_X
  sta TXT_X
  lda #$0044
  sta TXT_Y
  jsr draw_text
  rep #$20
  lda #msg_press
  sta TXT_PTR
  lda #PROMPT_X
  sta TXT_X
  lda #$0084
  sta TXT_Y
  jsr draw_text
  rep #$20
  rts
bo2_over:
  jsr draw_hud
  jsr draw_world_sh
  rep #$20
  lda #msg_over
  sta TXT_PTR
  lda #OVER_X
  sta TXT_X
  lda #$0044
  sta TXT_Y
  jsr draw_text
  rep #$20
  lda #msg_press
  sta TXT_PTR
  lda #PROMPT_X
  sta TXT_X
  lda #$0084
  sta TXT_Y
  jsr draw_text
  rep #$20
  rts
bo2_end:
  jsr draw_hud
  jsr draw_world_sh
  rep #$20
  lda #msg_end
  sta TXT_PTR
  lda #END_X
  sta TXT_X
  lda #$0044
  sta TXT_Y
  jsr draw_text
  rep #$20
  lda #msg_press
  sta TXT_PTR
  lda #PROMPT_X
  sta TXT_X
  lda #$0084
  sta TXT_Y
  jsr draw_text
  rep #$20
  rts
`;

  const stageDmaLines = asset.stageDma.map(s =>
    `  .byte $${s.bank.toString(16).padStart(2, '0').toUpperCase()},$00,$${(s.addr & 0xFF).toString(16).padStart(2, '0').toUpperCase()},$${((s.addr >> 8) & 0xFF).toString(16).padStart(2, '0').toUpperCase()}`);

  return [
    COMMON_DEFS,
    defs,
    COMMON_INIT,
    uploads,
    buildInitTail(),
    COMMON_ROUTINES,
    buildSfxRoutines(asset.sfxEnabled, asset.musicEnabled, asset.sfxBlob ? asset.sfxBlob.length : 0),
    src,
    COMMON_DATA,
    buildSfxData(asset.sfxBlob),
    'pal_bg:', ...dataLines(asset.palBg),
    'pal_spr:', ...dataLines(asset.palSpr),
    'bg_tiles:', ...dataLines(asset.bgTiles),
    'spr_tiles:', ...dataLines(asset.sprTiles),
    'font_tiles:', ...dataLines(asset.fontTiles),
    'stage_dma_tbl:', ...stageDmaLines,
    'spr_tile_tbl:', '  .byte ' + asset.sprTileTable.slice(0, 32).join(','),
    'ent_spr_tbl_sh:', '  .byte $00,$01,$02,$03,$05,$04,$06,$09,$0C,$0F,$12,$15',
    `msg_title: .byte ${asset.messages.title.join(',')}`,
    `msg_press: .byte ${asset.messages.press.join(',')}`,
    `msg_win: .byte ${asset.messages.win.join(',')}`,
    `msg_over: .byte ${asset.messages.over.join(',')}`,
    `msg_end: .byte ${asset.messages.end.join(',')}`,
  ].join('\n');
}
