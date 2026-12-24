// Platformer engine: emits a complete 65816 assembly program + data for a project.

import {
  COMMON_DEFS, COMMON_INIT, COMMON_ROUTINES, COMMON_DATA,
  uploadVramSeq, uploadCgramSeq, buildInitTail, buildSfxRoutines, buildSfxData,
} from './common.js';
import { dataLines } from './encode.js';

export function buildPlatformerSource(project, asset) {
  const defs = `
.equ BG1SC_VALUE $21
.equ START_LIVES ${Math.max(1, Math.min(9, project.settings.lives | 0))}
.equ STAGE_COUNT ${asset.stageCount}

; ---- Platformer direct page vars ----
.equ PL_X       $50
.equ PL_Y       $52
.equ PL_VX      $54
.equ PL_VY      $56
.equ PL_GROUND  $58
.equ PL_FACING  $5A
.equ PL_INV     $5C
.equ PL_PX      $5E
.equ PL_PY      $60
.equ CAM_X      $62
.equ START_X    $64
.equ START_Y    $66
.equ ENT_OFF    $68
.equ ENT_PX     $6A
.equ ENT_PY     $6C
.equ PROJ_PTR   $78
.equ PROJ_BASE  $07C0
.equ TITLE_X    ${asset.centers.title}
.equ PROMPT_X   ${asset.centers.prompt}
.equ WIN_X      ${asset.centers.win}
.equ OVER_X     ${asset.centers.over}
.equ END_X      ${asset.centers.end}
`;

  const uploads = [
    uploadVramSeq('bg_tiles', 0x0000, asset.bgTiles.length),
    uploadVramSeq('spr_tiles', 0x4000, asset.sprTiles.length),
    uploadVramSeq('font_tiles', 0x5000, asset.fontTiles.length),
    uploadCgramSeq('pal_bg', 32, 0),
    uploadCgramSeq('pal_spr', 32, 128),
  ].join('\n');

  const code = `
; ===========================================================================
; PLATFORMER GAME ENGINE
; ===========================================================================
game_init:
  rep #$30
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
  jsr load_level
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
  jsr load_level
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
  bcc ns_more
  lda #STATE_END
  sta GAME_STATE
  rts
ns_more:
  jsr begin_blank
  jsr stage_upload
  jsr load_level
  lda #STATE_PLAY
  sta GAME_STATE
  jsr music_play
  jsr end_blank
  rts

; Upload the current stage's tilemap to VRAM and copy its collision map and
; spawn table into WRAM. Must run with the screen blanked.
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
  ; BG tilemap -> VRAM $2000 (4096 bytes)
  lda stage_dma_tbl+2,x
  sta DMA_SRC
  lda #$1000
  sta DMA_LEN
  lda #$2000
  sta DMA_VRAM
  jsr upload_vram
  ; collision map -> WRAM STAGE_COLL (1024 bytes)
  rep #$30
  lda STAGE_NUM
  asl a
  asl a
  tax
  lda stage_dma_tbl+2,x
  clc
  adc #$1000
  sta DMA_SRC
  lda #$0400
  sta DMA_LEN
  lda #STAGE_COLL
  sta TMP_W0
  jsr copy_to_wram
  ; spawn table -> WRAM STAGE_WORK (256 bytes)
  rep #$30
  lda STAGE_NUM
  asl a
  asl a
  tax
  lda stage_dma_tbl+2,x
  clc
  adc #$1400
  sta DMA_SRC
  lda #$0100
  sta DMA_LEN
  lda #STAGE_WORK
  sta TMP_W0
  jsr copy_to_wram
  rts

; Load entities and reset the player at the Start marker.
load_level:
  rep #$30
  lda #START_LIVES
  cmp #$000A
  bcc pl_lives_ok
  lda #$0009
pl_lives_ok:
  sta HEALTH
  lda #$0800
  sta START_X
  lda #$3000
  sta START_Y
  lda #$0000
  ldx #$0000
pl_zero_loop:
  sta ENT_BASE,x
  inx
  inx
  cpx #$0200
  bne pl_zero_loop
  ; clear turret projectiles (16 slots x 8 bytes)
  lda #$0000
  ldx #$0000
pl_zero_proj:
  sta PROJ_BASE,x
  inx
  inx
  cpx #$0080
  bne pl_zero_proj
  ldy #$0000
  ldx #$0000
pl_spawn_loop:
  lda STAGE_WORK,y
  and #$00FF
  bne pl_spawn_has
  brl pl_spawn_done
pl_spawn_has:
  cmp #$0006
  beq pl_spawn_start
  ; store active entity record
  sta ENT_BASE,x
  lda STAGE_WORK+2,y
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  sta ENT_BASE+2,x
  lda STAGE_WORK+4,y
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  sta ENT_BASE+4,x
  lda STAGE_WORK+6,y
  sta ENT_BASE+14,x
  lda ENT_BASE,x
  cmp #$0001
  bne pl_chk_spiker
  lda #$0020
  bra pl_store_vx
pl_chk_spiker:
  cmp #$0002
  bne pl_vx_zero
  lda #$0030
  bra pl_store_vx
pl_vx_zero:
  lda #$0000
pl_store_vx:
  sta ENT_BASE+6,x
  lda #$0000
  sta ENT_BASE+8,x
  sta ENT_BASE+10,x
  sta ENT_BASE+12,x
  lda ENT_BASE,x
  cmp #$0007
  bne pl_spawn_advance
  jsr init_moving_platform
pl_spawn_advance:
  txa
  clc
  adc #$0010
  tax
  bra pl_spawn_next
pl_spawn_start:
  lda STAGE_WORK+2,y
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  sta START_X
  lda STAGE_WORK+4,y
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  sta START_Y
pl_spawn_next:
  tya
  clc
  adc #$0008
  tay
  brl pl_spawn_loop
pl_spawn_done:
  lda START_X
  sta PL_X
  lda START_Y
  sta PL_Y
  lda #$0000
  sta PL_VX
  sta PL_VY
  sta PL_GROUND
  sta PL_INV
  sta PL_FACING
  jsr update_camera
  rts

; Configure a moving platform entity from its packed extra word:
; bits 0-3 distance tiles, bit 4 vertical, bits 5-6 speed (0 slow, 1 normal, 2 fast).
; X = entity offset.
init_moving_platform:
  rep #$30
  lda ENT_BASE+14,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  and #$0003
  cmp #$0001
  beq imp_speed_normal
  bcc imp_speed_slow
  lda #$0040
  bra imp_speed_ready
imp_speed_slow:
  lda #$0020
  bra imp_speed_ready
imp_speed_normal:
  lda #$0030
imp_speed_ready:
  sta TMP_W0
  lda ENT_BASE+14,x
  and #$000F
  bne imp_dist_ok
  lda #$0003
imp_dist_ok:
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  sta TMP_W1
  lda ENT_BASE+14,x
  and #$0010
  bne imp_vertical
  ; horizontal shuttle between marker x and x + distance (clamped to 0xFC00)
  lda ENT_BASE+2,x
  sta ENT_BASE+10,x
  clc
  adc TMP_W1
  bcs imp_h_clamp
  cmp #$FC01
  bcc imp_h_ok
imp_h_clamp:
  lda #$FC00
imp_h_ok:
  sta ENT_BASE+12,x
  lda TMP_W0
  sta ENT_BASE+6,x
  lda #$0000
  sta ENT_BASE+8,x
  rts
imp_vertical:
  ; vertical shuttle between marker y and y + distance (clamped to 0xF000)
  lda ENT_BASE+4,x
  sta ENT_BASE+10,x
  clc
  adc TMP_W1
  bcs imp_v_clamp
  cmp #$F001
  bcc imp_v_ok
imp_v_clamp:
  lda #$F000
imp_v_ok:
  sta ENT_BASE+12,x
  lda TMP_W0
  sta ENT_BASE+8,x
  lda #$0000
  sta ENT_BASE+6,x
  rts

; ---------------------------------------------------------------------------
; Collision helpers
; ---------------------------------------------------------------------------
; get_collision: TMP_COL/TMP_ROW cell -> A16 = collision flags (0 outside map).
get_collision:
  rep #$20
  lda TMP_ROW
  cmp #$0010
  bcs gc_outside
  lda TMP_COL
  cmp #$0040
  bcs gc_outside
  lda TMP_ROW
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  clc
  adc TMP_COL
  tax
  sep #$20
  lda STAGE_COLL,x
  rep #$20
  and #$00FF
  rts
gc_outside:
  lda #$0000
  rts

; cell_solid: TMP_COL/TMP_ROW cell -> A16 = 1 if solid.
cell_solid:
  rep #$20
  jsr get_collision
  and #$0001
  rts

; solid_at_px: TMP_PX/TMP_PY pixels -> A16 = 1 if solid.
solid_at_px:
  rep #$20
  lda TMP_PX
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  lda TMP_PY
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  rts

; ---------------------------------------------------------------------------
; Moving platforms
; ---------------------------------------------------------------------------
; Update every moving platform and carry the player when standing on one.
update_moving_platforms:
  rep #$30
  ldx #$0000
ump_loop:
  lda ENT_BASE,x
  and #$00FF
  cmp #$0007
  bne ump_next
  jsr move_one_platform
ump_next:
  txa
  clc
  adc #$0010
  tax
  cpx #$0200
  bne ump_loop
  rts

; Move one moving platform between its two endpoints and carry a rider.
; X = entity offset; preserves X.
move_one_platform:
  rep #$30
  lda ENT_BASE+2,x
  sta TMP_W3
  lda ENT_BASE+4,x
  sta TMP_W4
  lda #$0000
  sta TMP_W2
  lda PL_GROUND
  beq mop_ride_done
  ; feet must be touching the platform top
  lda PL_Y
  clc
  adc #$0380
  sec
  sbc ENT_BASE+4,x
  bcs mop_feet_pos
  eor #$FFFF
  inc a
mop_feet_pos:
  cmp #$0080
  bcs mop_ride_done
  ; horizontal overlap
  lda PL_X
  sec
  sbc ENT_BASE+2,x
  bcc mop_x_left
  cmp #$0400
  bcs mop_ride_done
  bra mop_riding
mop_x_left:
  eor #$FFFF
  inc a
  cmp #$0300
  bcs mop_ride_done
mop_riding:
  lda #$0001
  sta TMP_W2
mop_ride_done:
  lda ENT_BASE+6,x
  bne mop_horizontal
  lda ENT_BASE+8,x
  bne mop_v_nonzero
  brl mop_done
mop_v_nonzero:
  bmi mop_v_neg
  lda ENT_BASE+4,x
  clc
  adc ENT_BASE+8,x
  cmp ENT_BASE+12,x
  bcc mop_v_store
  lda ENT_BASE+12,x
  sta ENT_BASE+4,x
  lda ENT_BASE+8,x
  eor #$FFFF
  inc a
  sta ENT_BASE+8,x
  brl mop_after
mop_v_store:
  sta ENT_BASE+4,x
  brl mop_after
mop_v_neg:
  lda ENT_BASE+4,x
  clc
  adc ENT_BASE+8,x
  bcc mop_v_min
  cmp ENT_BASE+10,x
  beq mop_v_min
  bcs mop_v_store
mop_v_min:
  lda ENT_BASE+10,x
  sta ENT_BASE+4,x
  lda ENT_BASE+8,x
  eor #$FFFF
  inc a
  sta ENT_BASE+8,x
  brl mop_after
mop_horizontal:
  bmi mop_h_neg
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  cmp ENT_BASE+12,x
  bcc mop_h_store
  lda ENT_BASE+12,x
  sta ENT_BASE+2,x
  lda ENT_BASE+6,x
  eor #$FFFF
  inc a
  sta ENT_BASE+6,x
  brl mop_after
mop_h_store:
  sta ENT_BASE+2,x
  brl mop_after
mop_h_neg:
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  bcc mop_h_min
  cmp ENT_BASE+10,x
  beq mop_h_min
  bcs mop_h_store
mop_h_min:
  lda ENT_BASE+10,x
  sta ENT_BASE+2,x
  lda ENT_BASE+6,x
  eor #$FFFF
  inc a
  sta ENT_BASE+6,x
mop_after:
  lda TMP_W2
  beq mop_done
  lda ENT_BASE+2,x
  sec
  sbc TMP_W3
  clc
  adc PL_X
  sta PL_X
  lda ENT_BASE+4,x
  sec
  sbc TMP_W4
  clc
  adc PL_Y
  sta PL_Y
mop_done:
  rts

; Land the falling player on top of any moving platform.
; Returns A16 = 1 (and zero flag clear) when it landed.
check_platform_landing:
  rep #$30
  lda PL_Y
  clc
  adc #$0380
  sta TMP_W0
  sec
  sbc PL_VY
  sta TMP_W1
  ldx #$0000
cpl_loop:
  lda ENT_BASE,x
  and #$00FF
  cmp #$0007
  bne cpl_next
  lda PL_X
  sec
  sbc ENT_BASE+2,x
  bcc cpl_x_left
  cmp #$0400
  bcs cpl_next
  bra cpl_x_ok
cpl_x_left:
  eor #$FFFF
  inc a
  cmp #$0300
  bcs cpl_next
cpl_x_ok:
  lda ENT_BASE+4,x
  cmp TMP_W1
  bcc cpl_next
  cmp TMP_W0
  beq cpl_land
  bcs cpl_next
cpl_land:
  lda ENT_BASE+4,x
  sec
  sbc #$0380
  sta PL_Y
  lda #$0000
  sta PL_VY
  lda #$0001
  sta PL_GROUND
  lda #$0001
  rts
cpl_next:
  txa
  clc
  adc #$0010
  tax
  cpx #$0200
  bne cpl_loop
  lda #$0000
  rts

; ---------------------------------------------------------------------------
; Player physics (6-bit fractional coordinates; 1 tile = 1024 units)
; ---------------------------------------------------------------------------
update_camera:
  rep #$30
  lda PL_X
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta PL_PX
  lda PL_Y
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta PL_PY
  lda PL_PX
  sec
  sbc #$0070
  bcs uc_positive
  lda #$0000
uc_positive:
  cmp #$0301
  bcc uc_ok
  lda #$0300
uc_ok:
  sta CAM_X
  sta SCROLL_X
  lda #$0000
  sta SCROLL_Y
  rts

; Horizontal movement with tile collision. Hitbox is 12 px wide.
move_player_x:
  rep #$20
  lda PL_VX
  bne mpx_has_vx
  rts
mpx_has_vx:
  bmi mpx_left
  lda PL_X
  clc
  adc PL_VX
  cmp #$FD00
  bcc mpx_right_ok
  lda #$FD00
mpx_right_ok:
  sta PL_X
  lda PL_X
  clc
  adc #$02FF
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  lda PL_Y
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  bne mpx_hit_right
  lda PL_Y
  clc
  adc #$037F
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  bne mpx_hit_right
  rts
mpx_hit_right:
  lda TMP_COL
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  sec
  sbc #$0300
  sta PL_X
  lda #$0000
  sta PL_VX
  rts
mpx_left:
  lda PL_X
  clc
  adc PL_VX
  sta PL_X
  bcs mpx_left_ok
  ; borrow out of the 16-bit add: the hitbox crossed the left edge of the level
mpx_left_edge:
  lda #$0000
  sta PL_X
  sta PL_VX
  rts
mpx_left_ok:
  lda PL_X
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  lda PL_Y
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  bne mpx_hit_left
  lda PL_Y
  clc
  adc #$037F
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  bne mpx_hit_left
  rts
mpx_hit_left:
  lda TMP_COL
  inc a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  sta PL_X
  lda #$0000
  sta PL_VX
mpx_done:
  rts

; Vertical movement with tile collision. Hitbox is 14 px tall.
move_player_y:
  rep #$20
  lda PL_VY
  bne mpy_has_vy
  rts
mpy_has_vy:
  bmi mpy_up
  lda PL_Y
  clc
  adc PL_VY
  sta PL_Y
  jsr check_platform_landing
  beq mpy_tile_check
  rts
mpy_tile_check:
  lda PL_Y
  clc
  adc #$037F
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  lda PL_X
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  jsr cell_solid
  bne mpy_land
  lda PL_X
  clc
  adc #$02FF
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  jsr cell_solid
  bne mpy_land
  rts
mpy_land:
  lda TMP_ROW
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  sec
  sbc #$0380
  sta PL_Y
  lda #$0000
  sta PL_VY
  lda #$0001
  sta PL_GROUND
  rts
mpy_up:
  lda PL_Y
  clc
  adc PL_VY
  sta PL_Y
  bmi mpy_ceiling_edge
  lda PL_Y
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  lda PL_X
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  jsr cell_solid
  bne mpy_bonk
  lda PL_X
  clc
  adc #$02FF
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  jsr cell_solid
  bne mpy_bonk
  rts
mpy_ceiling_edge:
  lda #$0000
  sta PL_Y
  sta PL_VY
  rts
mpy_bonk:
  lda TMP_ROW
  inc a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  sta PL_Y
  lda #$0000
  sta PL_VY
mpy_done:
  rts

hurt_player:
  rep #$20
  lda GAME_STATE
  cmp #STATE_PLAY
  bne hp_done
  lda PL_INV
  bne hp_done
  lda HEALTH
  dec a
  sta HEALTH
  bne hp_respawn
  lda #STATE_OVER
  sta GAME_STATE
  jsr music_fade
  lda #$0000
  sta PL_VX
  sta PL_VY
  rts
hp_respawn:
  lda #$005A
  sta PL_INV
  lda START_X
  sta PL_X
  lda START_Y
  sta PL_Y
  lda #$0000
  sta PL_VX
  sta PL_VY
  sta PL_GROUND
hp_done:
  rts

; ---------------------------------------------------------------------------
; Entities
; ---------------------------------------------------------------------------
; ent_touch_player: X = entity offset -> A16 = 1 when touching the player.
ent_touch_player:
  rep #$20
  lda ENT_BASE+2,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_W0
  lda ENT_BASE+4,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_W1
  lda TMP_W0
  sec
  sbc PL_PX
  cmp #$000E
  bcc etp_x_ok
  lda PL_PX
  sec
  sbc TMP_W0
  cmp #$000E
  bcs etp_no
etp_x_ok:
  lda TMP_W1
  sec
  sbc PL_PY
  cmp #$0010
  bcc etp_y_ok
  lda PL_PY
  sec
  sbc TMP_W1
  cmp #$0010
  bcs etp_no
etp_y_ok:
  lda #$0001
  rts
etp_no:
  lda #$0000
  rts

; patrol_entity: X = entity offset. Walks back and forth, turning at walls and ledges.
patrol_entity:
  rep #$30
  stx ENT_OFF
  lda ENT_BASE+6,x
  bne pe_has_vx
  brl pe_done
pe_has_vx:
  bmi pe_left
  ; moving right: cell at right edge = (x + 0x380) >> 10
  lda ENT_BASE+2,x
  clc
  adc #$0380
  bra pe_col_ready
pe_left:
  ; moving left: cell just left of the hitbox = (x + 0x7F) >> 10
  lda ENT_BASE+2,x
  clc
  adc #$007F
pe_col_ready:
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  ; wall check at top row of the entity hitbox
  lda ENT_BASE+4,x
  clc
  adc #$0080
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  beq pe_top_clear
  brl pe_reverse
pe_top_clear:
  ldx ENT_OFF
  ; wall check at bottom row of the entity hitbox
  lda ENT_BASE+4,x
  clc
  adc #$03FF
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  beq pe_bottom_clear
  brl pe_reverse
pe_bottom_clear:
  ldx ENT_OFF
`;
  const code2 = `
  ; floor below the leading edge
  lda ENT_BASE+4,x
  clc
  adc #$03FF
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  inc a
  sta TMP_ROW
  jsr cell_solid
  bne pe_move
  ldx ENT_OFF
  ; no floor ahead: turn around only if standing on a floor under the center
  lda ENT_BASE+2,x
  clc
  adc #$0200
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  jsr cell_solid
  bne pe_reverse
pe_move:
  ldx ENT_OFF
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  sta ENT_BASE+2,x
pe_done:
  ldx ENT_OFF
  rts
pe_reverse:
  ldx ENT_OFF
  lda ENT_BASE+6,x
  eor #$FFFF
  inc a
  sta ENT_BASE+6,x
  bra pe_done

; Update one active entity. X = entity offset; returns via RTS.
update_one_entity:
  rep #$30
  lda ENT_BASE,x
  and #$00FF
  sta TMP_TILE
  cmp #$0007
  bne uoe_chk8
  brl uoe_platform
uoe_chk8:
  cmp #$0008
  bne uoe_chk9
  brl uoe_spring
uoe_chk9:
  cmp #$0009
  bne uoe_chk3
  brl uoe_turret
uoe_chk3:
  cmp #$0003
  beq uoe_collect
  cmp #$0004
  beq uoe_collect
  cmp #$0005
  beq uoe_goal
  ; enemy
  jsr patrol_entity
  ldx ENT_OFF
  jsr ent_touch_player
  bne uoe_enemy_touch
  rts
uoe_enemy_touch:
  lda PL_VY
  bmi uoe_hurt
  beq uoe_hurt
  ; stomp: deactivate, score, bounce
  lda #$0000
  sta ENT_BASE,x
  lda TMP_TILE
  cmp #$0002
  bne uoe_stomp_slime
  lda #$0200
  bra uoe_stomp_score
uoe_stomp_slime:
  lda #$0100
uoe_stomp_score:
  jsr add_score
  lda #$FF60
  sta PL_VY
  lda #$0000
  sta PL_GROUND
  lda #SFX_STOMP
  jsr sfx_play
  rts
uoe_hurt:
  jsr hurt_player
  rts
uoe_collect:
  jsr ent_touch_player
  bne uoe_collect_go
  rts
uoe_collect_go:
  lda #$0000
  sta ENT_BASE,x
  lda TMP_TILE
  cmp #$0004
  beq uoe_heart
  lda #$0010
  jsr add_score
  lda #SFX_COIN
  jsr sfx_play
  rts
uoe_heart:
  lda #$0100
  jsr add_score
  lda HEALTH
  cmp #$0009
  bcs uoe_heart_done
  inc a
  sta HEALTH
uoe_heart_done:
  rts
uoe_goal:
  jsr ent_touch_player
  bne uoe_goal_touch
  rts
uoe_goal_touch:
  lda #$1000
  jsr add_score
  lda #SFX_CLEAR
  jsr sfx_play
  lda #STATE_WIN
  sta GAME_STATE
  jsr music_fade
  lda #$0000
  sta PL_VX
  sta PL_VY
  rts
uoe_platform:
  rts
uoe_spring:
  jsr ent_touch_player
  beq uoe_spring_done
  lda PL_VY
  bmi uoe_spring_done
  lda ENT_BASE+14,x
  and #$0003
  beq uoe_spring_low
  cmp #$0002
  beq uoe_spring_high
  lda #$FE40
  bra uoe_spring_set
uoe_spring_low:
  lda #$FE80
  bra uoe_spring_set
uoe_spring_high:
  lda #$FE00
uoe_spring_set:
  sta PL_VY
  lda #$0000
  sta PL_GROUND
  lda #SFX_JUMP
  jsr sfx_play
uoe_spring_done:
  rts
uoe_turret:
  lda ENT_BASE+12,x
  inc a
  sta ENT_BASE+12,x
  lda ENT_BASE+14,x
  lsr a
  lsr a
  and #$0003
  cmp #$0001
  beq uoe_turret_rate_normal
  bcc uoe_turret_rate_slow
  lda #$0040
  bra uoe_turret_rate_ready
uoe_turret_rate_slow:
  lda #$0096
  bra uoe_turret_rate_ready
uoe_turret_rate_normal:
  lda #$0064
uoe_turret_rate_ready:
  sta TMP_W0
  lda ENT_BASE+12,x
  cmp TMP_W0
  bcc uoe_turret_no_fire
  lda #$0000
  sta ENT_BASE+12,x
  jsr turret_fire
uoe_turret_no_fire:
  jsr ent_touch_player
  beq uoe_turret_done
  jsr hurt_player
uoe_turret_done:
  rts

; Fire a slow projectile from turret entity X according to its facing config.
turret_fire:
  rep #$30
  lda ENT_BASE+2,x
  clc
  adc #$0100
  sta TMP_W0
  lda ENT_BASE+4,x
  clc
  adc #$0100
  sta TMP_W1
  lda ENT_BASE+14,x
  and #$0003
  beq tf_left
  cmp #$0001
  beq tf_right
  lda #$0028
  sta TMP_W2
  jsr spawn_projectile
  lda #$FFD8
  sta TMP_W2
  jsr spawn_projectile
  bra tf_sound
tf_left:
  lda #$FFD8
  sta TMP_W2
  jsr spawn_projectile
  bra tf_sound
tf_right:
  lda #$0028
  sta TMP_W2
  jsr spawn_projectile
tf_sound:
  lda #SFX_SHOT
  jsr sfx_play
  rts

; Spawn a projectile at TMP_W0/TMP_W1 with horizontal velocity TMP_W2.
spawn_projectile:
  rep #$30
  phx
  phy
  ldy #$0000
spj_find:
  lda PROJ_BASE+6,y
  beq spj_free
  tya
  clc
  adc #$0008
  tay
  cpy #$0080
  bne spj_find
  ply
  plx
  rts
spj_free:
  lda TMP_W0
  sta PROJ_BASE,y
  lda TMP_W1
  sta PROJ_BASE+2,y
  lda TMP_W2
  sta PROJ_BASE+4,y
  lda #$0001
  sta PROJ_BASE+6,y
  ply
  plx
  rts

; Move turret projectiles, stop them on solid tiles and hurt the player on touch.
update_projectiles:
  rep #$30
  lda #$0000
  sta PROJ_PTR
upj_loop:
  ldx PROJ_PTR
  lda PROJ_BASE+6,x
  beq upj_next
  lda PROJ_BASE+4,x
  bmi upj_move_left
  lda PROJ_BASE,x
  clc
  adc PROJ_BASE+4,x
  bcs upj_kill
  bra upj_moved
upj_move_left:
  lda PROJ_BASE,x
  clc
  adc PROJ_BASE+4,x
  bcc upj_kill
upj_moved:
  sta PROJ_BASE,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  lda PROJ_BASE+2,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  bne upj_kill
  ldx PROJ_PTR
  jsr proj_hits_player
  beq upj_next
  ldx PROJ_PTR
  lda #$0000
  sta PROJ_BASE+6,x
  jsr hurt_player
  bra upj_next
upj_kill:
  ldx PROJ_PTR
  lda #$0000
  sta PROJ_BASE+6,x
upj_next:
  lda PROJ_PTR
  clc
  adc #$0008
  sta PROJ_PTR
  cmp #$0080
  bne upj_loop
  rts

; proj_hits_player: X = projectile offset -> A16 = 1 when overlapping the hero.
proj_hits_player:
  rep #$20
  lda PROJ_BASE,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_W0
  lda PROJ_BASE+2,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_W1
  lda TMP_W0
  clc
  adc #$0008
  cmp PL_PX
  bcc php_no
  beq php_no
  lda PL_PX
  clc
  adc #$000C
  cmp TMP_W0
  bcc php_no
  beq php_no
  lda TMP_W1
  clc
  adc #$0008
  cmp PL_PY
  bcc php_no
  beq php_no
  lda PL_PY
  clc
  adc #$000E
  cmp TMP_W1
  bcc php_no
  beq php_no
  lda #$0001
  rts
php_no:
  lda #$0000
  rts

update_entities:
  rep #$30
  ldx #$0000
ue_loop:
  stx ENT_OFF
  lda ENT_BASE,x
  and #$00FF
  beq ue_next
  jsr update_one_entity
  ldx ENT_OFF
ue_next:
  txa
  clc
  adc #$0010
  tax
  cpx #$0200
  bne ue_loop
  rts

; ---------------------------------------------------------------------------
; Frame update
; ---------------------------------------------------------------------------
game_update:
  rep #$30
  inc FRAME_W
  lda PL_INV
  beq gu_no_inv
  dec PL_INV
gu_no_inv:
  lda GAME_STATE
  cmp #STATE_PLAY
  bne gu_other
  brl update_playing
gu_other:
  cmp #STATE_TITLE
  beq gu_title
  cmp #STATE_WIN
  beq gu_win
  ; game over / final ending: wait for Start, A or B, then restart from stage 1
  lda NEW_W
  and #$9080
  beq gu_done
  jsr start_game
  jsr music_play
  rts
gu_title:
  lda NEW_W
  and #$9080
  beq gu_done
  jsr start_game
  rts
gu_win:
  lda NEW_W
  and #$9080
  beq gu_done
  jsr next_stage
gu_done:
  rts

update_playing:
  rep #$30
  jsr update_moving_platforms
  ; horizontal intent
  lda #$0000
  sta PL_VX
  lda JOY_W
  and #PAD_LEFT
  beq up_chk_right
  lda #$FFA0
  sta PL_VX
  lda #$0001
  sta PL_FACING
  bra up_horiz_ready
up_chk_right:
  lda JOY_W
  and #PAD_RIGHT
  beq up_horiz_ready
  lda #$0060
  sta PL_VX
  lda #$0000
  sta PL_FACING
up_horiz_ready:
  ; jump
  lda PL_GROUND
  beq up_no_jump
  lda NEW_W
  and #PAD_JUMP
  beq up_no_jump
  lda #$FEA0
  sta PL_VY
  lda #$0000
  sta PL_GROUND
  lda #SFX_JUMP
  jsr sfx_play
up_no_jump:
  ; short hop when jump is released early
  lda JOY_W
  and #PAD_JUMP
  bne up_jump_held
  lda PL_VY
  bpl up_jump_held
  cmp #$FFA0
  bcs up_jump_held
  lda #$FFA0
  sta PL_VY
up_jump_held:
  ; gravity + terminal velocity
  lda PL_VY
  clc
  adc #$000C
  sta PL_VY
  bmi up_grav_done
  cmp #$0140
  bcc up_grav_done
  lda #$0140
  sta PL_VY
up_grav_done:
  jsr move_player_x
  lda #$0000
  sta PL_GROUND
  jsr move_player_y
  ; falling off the map
  lda PL_Y
  cmp #$3E80
  bcc up_check_hazard
  jsr hurt_player
  bra up_after_hazard
up_check_hazard:
  lda PL_X
  clc
  adc #$0180
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  lda PL_Y
  clc
  adc #$01C0
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr get_collision
  and #$0002
  beq up_after_hazard
  jsr hurt_player
up_after_hazard:
  jsr update_camera
  lda GAME_STATE
  cmp #STATE_PLAY
  bne up_done
  jsr update_entities
  lda GAME_STATE
  cmp #STATE_PLAY
  bne up_done
  jsr update_projectiles
up_done:
  rts

; ---------------------------------------------------------------------------
; OAM construction
; ---------------------------------------------------------------------------
draw_world:
  rep #$30
  lda GAME_STATE
  cmp #STATE_OVER
  beq dw_entities
  lda PL_INV
  beq dw_draw_player
  lda FRAME_W
  and #$0002
  bne dw_entities
dw_draw_player:
  lda PL_PX
  sec
  sbc CAM_X
  bmi dw_entities
  sta SPR_X
  lda PL_PY
  sta SPR_Y
  lda #$0000
  sta SPR_TILE
  lda #$0030            ; OAM priority 3 so sprites draw in front of BG1
  sta SPR_ATTR
  lda PL_FACING
  beq dw_attr_ready
  lda #$0070            ; priority 3 + horizontal flip
  sta SPR_ATTR
dw_attr_ready:
  jsr add_spr16
  rep #$20
dw_entities:
  ldx #$0000
dw_ent_loop:
  lda ENT_BASE,x
  and #$00FF
  beq dw_ent_next
  lda ENT_BASE+2,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sec
  sbc CAM_X
  bmi dw_ent_next
  cmp #$0100
  bcs dw_ent_next
  sta SPR_X
  lda ENT_BASE+4,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta SPR_Y
  sep #$20
  lda ENT_BASE,x
  tay
  lda ent_spr_tbl,y
  tay
  lda spr_tile_tbl,y
  sta SPR_TILE
  rep #$20
  lda #$0030            ; OAM priority 3 so sprites draw in front of BG1
  sta SPR_ATTR
  lda ENT_BASE,x
  and #$00FF
  cmp #$0009
  bne dw_ent_attr_ready
  lda ENT_BASE+14,x
  and #$0003
  bne dw_ent_attr_ready
  lda #$0070            ; left-facing turret
  sta SPR_ATTR
dw_ent_attr_ready:
  jsr add_spr16
  rep #$20
dw_ent_next:
  txa
  clc
  adc #$0010
  tax
  cpx #$0200
  bne dw_ent_loop
  ; turret projectiles (8x8 font tile 51)
  ldx #$0000
dw_proj_loop:
  lda PROJ_BASE+6,x
  beq dw_proj_next
  lda PROJ_BASE,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sec
  sbc CAM_X
  sta SPR_X
  lda PROJ_BASE+2,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta SPR_Y
  lda #$0033
  sta SPR_TILE
  lda #$0031
  sta SPR_ATTR
  jsr add_spr8
  rep #$20
dw_proj_next:
  txa
  clc
  adc #$0008
  tax
  cpx #$0080
  bne dw_proj_loop
  rts

build_oam:
  rep #$30
  jsr reset_oam
  jsr update_camera
  lda GAME_STATE
  cmp #STATE_TITLE
  bne bo_not_title
  brl bo_title
bo_not_title:
  cmp #STATE_WIN
  bne bo_not_win
  brl bo_win
bo_not_win:
  cmp #STATE_END
  bne bo_not_end
  brl bo_end
bo_not_end:
  cmp #STATE_OVER
  bne bo_not_over
  brl bo_over
bo_not_over:
  jsr draw_hud
  jsr draw_world
  rep #$20
  rts
bo_title:
  jsr draw_world
  lda #msg_title
  sta TXT_PTR
  lda #TITLE_X
  sta TXT_X
  lda #$0018
  sta TXT_Y
  jsr draw_text
  rep #$20
  lda #msg_press
  sta TXT_PTR
  lda #PROMPT_X
  sta TXT_X
  lda #$00B8
  sta TXT_Y
  jsr draw_text
  rep #$20
  rts
bo_win:
  jsr draw_hud
  jsr draw_world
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
bo_over:
  jsr draw_hud
  jsr draw_world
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
bo_end:
  jsr draw_hud
  jsr draw_world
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

  const fullCode = code + code2;

  const src = [
    COMMON_DEFS,
    defs,
    COMMON_INIT,
    uploads,
    buildInitTail(),
    COMMON_ROUTINES,
    buildSfxRoutines(asset.sfxEnabled, asset.musicEnabled, asset.sfxBlob ? asset.sfxBlob.length : 0),
    fullCode,
    COMMON_DATA,
    buildSfxData(asset.sfxBlob),
    // ---------------- data ----------------
    'pal_bg:', ...dataLines(asset.palBg),
    'pal_spr:', ...dataLines(asset.palSpr),
    'bg_tiles:', ...dataLines(asset.bgTiles),
    'spr_tiles:', ...dataLines(asset.sprTiles),
    'font_tiles:', ...dataLines(asset.fontTiles),
    'stage_dma_tbl:', ...stageDmaLines,
    'spr_tile_tbl:', '  .byte ' + asset.sprTileTable.slice(0, 16).join(','),
    'ent_spr_tbl:', '  .byte $00,$01,$05,$02,$04,$03,$00,$06,$07,$08',
    `msg_title: .byte ${asset.messages.title.join(',')}`,
    `msg_press: .byte ${asset.messages.press.join(',')}`,
    `msg_win: .byte ${asset.messages.win.join(',')}`,
    `msg_over: .byte ${asset.messages.over.join(',')}`,
    `msg_end: .byte ${asset.messages.end.join(',')}`,
  ].join('\n');

  return src;
}
