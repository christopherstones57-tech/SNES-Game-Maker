// Platformer engine: emits a complete 65816 assembly program + data for a project.

import {
  COMMON_DEFS, COMMON_INIT, COMMON_ROUTINES, COMMON_DATA,
  uploadVramSeq, uploadCgramSeq, buildInitTail, buildSfxRoutines, buildSfxData,
} from './common.js';
import { dataLines, metaTileTopLeft } from './encode.js';
import { SPIKES_TILE } from '../art.js';

export function buildPlatformerSource(project, asset) {
  const spikeBase = metaTileTopLeft(SPIKES_TILE);
  const spikeVram = [spikeBase, spikeBase + 1, spikeBase + 16, spikeBase + 17].map(t => t * 16);
  const spikeUploadCode = [
    { off: 0x00, vram: spikeVram[0] },
    { off: 0x20, vram: spikeVram[1] },
    { off: 0x40, vram: spikeVram[2] },
    { off: 0x60, vram: spikeVram[3] },
  ].map(({ off, vram }) => [
    '  lda TMP_W0',
    ...(off ? ['  clc', `  adc #$${off.toString(16).padStart(4, '0').toUpperCase()}`] : []),
    '  sta DMA_SRC',
    '  lda #$0020',
    '  sta DMA_LEN',
    `  lda #$${vram.toString(16).padStart(4, '0').toUpperCase()}`,
    '  sta DMA_VRAM',
    '  jsr upload_vram',
  ].join('\n')).join('\n');
  const defs = `
.equ BG1SC_VALUE $20
.equ START_LIVES ${Math.max(1, Math.min(9, project.settings.lives | 0))}
.equ STAGE_COUNT ${asset.stageCount}
.equ CLOUD_SPR_TILE ${asset.sprTileTable[9]}
.equ COIN_SPR_TILE ${asset.sprTileTable[2]}
.equ HERO_RUN1_TILE ${asset.sprTileTable[10]}
.equ HERO_RUN2_TILE ${asset.sprTileTable[11]}
.equ HERO_RUN3_TILE ${asset.sprTileTable[12]}
.equ CHECKPOINT_LIT_TILE ${asset.sprTileTable[14]}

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
.equ STAGE_BANK $7A
.equ STAGE_PTR  $7C
.equ STREAM_FIRST $7E
.equ STREAM_COL $80
.equ STREAM_TMP $82
.equ PROJ_BASE  $0100
.equ COL_BUF    $0180
.equ POP_BASE   $0190
.equ BULLET_BASE $01D0
.equ REBUILD_BUF $0D00
.equ STAGE_COLL $3000          ; collision map lives in upper WRAM (bank $7E)
.equ ENT_SNAP   $5000          ; starting entity table, restored to respawn enemies
.equ CLOUD_BUF  $1F00
.equ SPAWN_PTR  $A6
.equ SPAWN_REC  $A8
.equ PL_PREV_Y  $AA
.equ PL_FALLING $AC
.equ ENT_ANIM   $AE
.equ REBUILD_PHASE $84
.equ RBD_FIRST  $86
.equ RBD_VT     $88
.equ RBD_LEFT   $8A
.equ RBD_PTR    $8C
.equ RBD_CNT    $8E
.equ PL_ANIM_FRM $90
.equ PL_ANIM_TMR $92
.equ RESP_X     $94
.equ RESP_Y     $96
.equ HERO_SHOOT $98
.equ PL_FIRE_TMR $9A
.equ HB_PTR     $9C
.equ SPIKE_UP   $9E
.equ SPIKE_TMR  $A0
.equ SPIKE_PENDING $A2
.equ DEATH_TMR  $A4
.equ ENT_END    $B0
.equ MOVERS_FLAG $B2
.equ DEATH_FRAMES 100
.equ SPIKE_DOWN_TIME 90
.equ SPIKE_UP_TIME 90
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
  sta REBUILD_PHASE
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

; Upload the current stage's collision map and moving-cloud table into WRAM
; and remember where its tilemap and spawn records live. Must run with the
; screen blanked.
stage_upload:
  rep #$30
  lda STAGE_NUM
  asl a
  asl a
  tax
  sep #$20
  lda stage_dma_tbl,x
  sta STAGE_BANK
  rep #$20
  lda stage_dma_tbl+2,x
  sta STAGE_PTR
  ; collision map (5120 bytes) -> upper WRAM STAGE_COLL
  clc
  adc #$1400
  sta DMA_SRC
  sep #$20
  lda STAGE_BANK
  sta DMA_SRC+2
  rep #$20
  lda #$1400
  sta DMA_LEN
  lda #STAGE_COLL
  sta TMP_W0
  jsr copy_to_wram
  ; moving-cloud table (64 bytes) -> WRAM CLOUD_BUF
  lda STAGE_PTR
  clc
  adc #$2C00
  sta DMA_SRC
  sep #$20
  lda STAGE_BANK
  sta DMA_SRC+2
  rep #$20
  lda #$0040
  sta DMA_LEN
  lda #CLOUD_BUF
  sta TMP_W0
  jsr copy_to_wram
  rts

; ---------------------------------------------------------------------------
; Wide-level tilemap streaming
; The 320-tile-wide stage is stored column-major in ROM (16 tile ids per
; column). The SNES BG map is a 32x32 window (32 columns x 32 rows), so the
; engine keeps a 32-column ring of tile columns in VRAM and slides it as the
; camera moves: slot = column mod 32. Each new column is converted to VRAM
; words through tile_word_tbl (which also sets the high-priority bit on solid
; and hazard tiles so drifting clouds stay behind the terrain).
; ---------------------------------------------------------------------------
; stream_load_col: A16 = global tile column (0..319). Clobbers X, preserves Y.
stream_load_col:
  rep #$30
  phy
  sta STREAM_COL
  ; Fetch this column's 16 tile ids from the stage map into COL_BUF.
  asl a
  asl a
  asl a
  asl a
  clc
  adc STAGE_PTR
  sta DMA_SRC
  sep #$20
  lda STAGE_BANK
  sta DMA_SRC+2
  rep #$20
  lda #$0010
  sta DMA_LEN
  lda #COL_BUF
  sta TMP_W0
  jsr copy_to_wram
  ; VMAIN = $81: increment VRAM address by 32 words after each high-byte write.
  sep #$20
  lda #$81
  sta $2115
  rep #$20
  lda STREAM_COL
  and #$001F
  clc
  adc #$2000
  sta DMA_VRAM
  sep #$20
  lda DMA_VRAM
  sta $2116
  lda DMA_VRAM+1
  sta $2117
  lda #$00
  xba                  ; clear the hidden high byte so TAY gives a 16-bit table offset
  ldx #$0000
slc_row_loop:
  lda COL_BUF,x
  asl a
  tay
  lda tile_word_tbl,y
  sta $2118
  iny
  lda tile_word_tbl,y
  sta $2119
  inx
  cpx #$0010
  bne slc_row_loop
  rep #$30
  ply
  rts

; Fill all 32 ring slots for the camera's current window. Runs while blanked.
stream_rebuild:
  rep #$30
  phy
  lda CAM_X
  lsr a
  lsr a
  lsr a
  lsr a
  sec
  sbc #$0008
  bcs sr_pos
  lda #$0000
sr_pos:
  cmp #$0121
  bcc sr_clamped
  lda #$0120
sr_clamped:
  sta STREAM_FIRST
  sta STREAM_COL
  ldy #$0020
sr_loop:
  lda STREAM_COL
  jsr stream_load_col
  inc STREAM_COL
  dey
  bne sr_loop
  ply
  rts

; Copy the current Spikes animation frame into tile 7's four 8x8 VRAM slots.
upload_spike_frame:
  rep #$30
  lda SPIKE_UP
  beq usf_down
  lda #spike_up_tiles
  bra usf_src_ok
usf_down:
  lda #spike_down_tiles
usf_src_ok:
  sta TMP_W0
  sep #$20
  lda #$00            ; spike frame tables live in bank 0, not the stage bank
  sta DMA_SRC+2
  rep #$30
${spikeUploadCode}
  rep #$30
  rts

; NMI vblank hook: slide the window by one column when the camera crosses a
; tile boundary, keeping the visible columns and plenty of look-ahead loaded.
vblank_stream:
  rep #$30
  lda REBUILD_PHASE
  beq vs_spike_frame
  cmp #$0001
  beq vs_flush_a
  cmp #$0003
  beq vs_flush_b
  rts
vs_flush_a:
  jsr flush_batch_a
  lda #$0002
  sta REBUILD_PHASE
  rts
vs_flush_b:
  jsr flush_batch_b
  lda #$0000
  sta REBUILD_PHASE
  rts
vs_spike_frame:
  lda SPIKE_PENDING
  beq vs_slide
  jsr upload_spike_frame
  lda #$0000
  sta SPIKE_PENDING
vs_slide:
  lda CAM_X
  lsr a
  lsr a
  lsr a
  lsr a
  sec
  sbc #$0008
  bcs vs_pos
  lda #$0000
vs_pos:
  cmp #$0121
  bcc vs_clamped
  lda #$0120
vs_clamped:
  sta STREAM_TMP
  cmp STREAM_FIRST
  beq vs_done
  bcc vs_left
  ; Moved right: window start +1, load column FIRST + 32.
  lda STREAM_FIRST
  inc a
  sta STREAM_FIRST
  clc
  adc #$001F
  jsr stream_load_col
  rts
vs_left:
  ; Moved left: window start -1, load that new left column.
  lda STREAM_FIRST
  dec a
  sta STREAM_FIRST
  jsr stream_load_col
vs_done:
  rts

; ---------------------------------------------------------------------------
; Screen-on ring rebuild (used after losing a life).

; Losing a life used to force-blank the screen while stream_rebuild rewrote the
; whole ring, which flashed. Instead the 16 visible columns are staged in WRAM
; as BG map words during the respawn frame, then copied into their VRAM ring
; slots by DMA inside the next vblank (and the 16 margin columns one frame
; later), so the display is never blanked while respawning.
; REBUILD_BUF ($0D00-$0EFF) sits above the 128 entity slots.
; ---------------------------------------------------------------------------
; Stage one map column into RBD_PTR as 16 BG map words (32 bytes, little-endian).
; Inputs: A16 = global tile column, RBD_PTR = WRAM destination. Preserves X, Y.
stage_column:
  rep #$30
  phx
  phy
  sta TMP_W2
  asl a
  asl a
  asl a
  asl a
  clc
  adc STAGE_PTR
  sta DMA_SRC
  sep #$20
  lda STAGE_BANK
  sta DMA_SRC+2
  rep #$20
  lda #$0010
  sta DMA_LEN
  lda #COL_BUF
  sta TMP_W0
  jsr copy_to_wram
  rep #$30
  ldx #$0000
  ldy #$0000
scv_loop:
  phy
  lda COL_BUF,x
  and #$00FF
  asl a
  tay
  lda tile_word_tbl,y
  ply
  sta (RBD_PTR),y
  iny
  iny
  inx
  cpx #$0010
  bne scv_loop
  rep #$30
  ply
  plx
  rts

; DMA the 32 staged bytes at RBD_PTR into the VRAM ring slot of column A16.
; VMAIN=$81 steps VMADD by 32 words after each high-byte write, so the 16 words
; land down one tilemap column. Preserves X, Y.
vram_dma_col:
  rep #$30
  phx
  and #$001F
  clc
  adc #$2000
  sta DMA_VRAM
  sep #$20
  lda #$81
  sta $2115
  lda DMA_VRAM
  sta $2116
  lda DMA_VRAM+1
  sta $2117
  lda #$01
  sta $4300
  lda #$18
  sta $4301
  lda RBD_PTR
  sta $4302
  lda RBD_PTR+1
  sta $4303
  lda #$00
  sta $4304
  lda #$20
  sta $4305
  lda #$00
  sta $4306
  lda #$01
  sta $420B
  rep #$30
  plx
  rts

; Stage the 16 visible columns into REBUILD_BUF and arm the rebuild. Runs in
; the respawn frame while the screen stays on.
rebuild_begin:
  rep #$30
  lda CAM_X
  lsr a
  lsr a
  lsr a
  lsr a
  sec
  sbc #$0008
  bcs rb_pos
  lda #$0000
rb_pos:
  cmp #$0121
  bcc rb_clamped
  lda #$0120
rb_clamped:
  sta STREAM_FIRST
  sta RBD_FIRST
  lda CAM_X
  lsr a
  lsr a
  lsr a
  lsr a
  cmp #$0131
  bcc rb_vt
  lda #$0130
rb_vt:
  sta RBD_VT
  sec
  sbc RBD_FIRST
  sta RBD_LEFT
  lda #REBUILD_BUF
  sta RBD_PTR
  lda RBD_VT
  sta STREAM_COL
  lda #$0010
  sta RBD_CNT
rbb_loop:
  lda STREAM_COL
  jsr stage_column
  inc STREAM_COL
  lda RBD_PTR
  clc
  adc #$0020
  sta RBD_PTR
  dec RBD_CNT
  bne rbb_loop
  lda #$0001
  sta REBUILD_PHASE
  rts

; Flush the 16 visible columns staged by rebuild_begin (called in vblank).
flush_batch_a:
  rep #$30
  lda #REBUILD_BUF
  sta RBD_PTR
  lda RBD_VT
  sta STREAM_COL
  lda #$0010
  sta RBD_CNT
fba_loop:
  lda STREAM_COL
  jsr vram_dma_col
  inc STREAM_COL
  lda RBD_PTR
  clc
  adc #$0020
  sta RBD_PTR
  dec RBD_CNT
  bne fba_loop
  rts

; Stage the 16 margin columns of the ring window (left margin RBD_FIRST..VT-1
; then right margin VT+16..FIRST+31). Runs during active display, no VRAM access.
rebuild_stage_b:
  rep #$30
  lda #REBUILD_BUF
  sta RBD_PTR
  lda RBD_FIRST
  sta STREAM_COL
  lda RBD_LEFT
  sta RBD_CNT
rsb_left:
  lda RBD_CNT
  beq rsb_right_init
  lda STREAM_COL
  jsr stage_column
  inc STREAM_COL
  lda RBD_PTR
  clc
  adc #$0020
  sta RBD_PTR
  dec RBD_CNT
  bra rsb_left
rsb_right_init:
  lda RBD_VT
  clc
  adc #$0010
  sta STREAM_COL
  lda #$0010
  sec
  sbc RBD_LEFT
  sta RBD_CNT
rsb_right:
  lda RBD_CNT
  beq rsb_done
  lda STREAM_COL
  jsr stage_column
  inc STREAM_COL
  lda RBD_PTR
  clc
  adc #$0020
  sta RBD_PTR
  dec RBD_CNT
  bra rsb_right
rsb_done:
  lda #$0003
  sta REBUILD_PHASE
  rts

; Flush the 16 margin columns staged by rebuild_stage_b (called in vblank).
flush_batch_b:
  rep #$30
  lda #REBUILD_BUF
  sta RBD_PTR
  lda RBD_FIRST
  sta STREAM_COL
  lda RBD_LEFT
  sta RBD_CNT
fbb_left:
  lda RBD_CNT
  beq fbb_right_init
  lda STREAM_COL
  jsr vram_dma_col
  inc STREAM_COL
  lda RBD_PTR
  clc
  adc #$0020
  sta RBD_PTR
  dec RBD_CNT
  bra fbb_left
fbb_right_init:
  lda RBD_VT
  clc
  adc #$0010
  sta STREAM_COL
  lda #$0010
  sec
  sbc RBD_LEFT
  sta RBD_CNT
fbb_right:
  lda RBD_CNT
  beq fbb_done
  lda STREAM_COL
  jsr vram_dma_col
  inc STREAM_COL
  lda RBD_PTR
  clc
  adc #$0020
  sta RBD_PTR
  dec RBD_CNT
  bra fbb_right
fbb_done:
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
  lda #$0100
  sta START_X
  lda #$0600
  sta START_Y
  lda #$0000
  sta MOVERS_FLAG
  sta ENT_END
  ldx #$0000
pl_zero_loop:
  sta ENT_BASE,x
  inx
  inx
  cpx #$0800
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
  ; clear popped coins (8 slots x 8 bytes)
  lda #$0000
  ldx #$0000
pl_zero_pop:
  sta POP_BASE,x
  inx
  inx
  cpx #$0040
  bne pl_zero_pop
  ; no blaster at stage start; clear its bullets (4 slots x 8 bytes)
  lda #$0000
  sta HERO_SHOOT
  sta PL_FIRE_TMR
  ldx #$0000
pl_zero_bullets:
  sta BULLET_BASE,x
  inx
  inx
  cpx #$0020
  bne pl_zero_bullets
  lda STAGE_PTR
  clc
  adc #$2800
  sta SPAWN_PTR
  ldx #$0000
pl_spawn_loop:
  ; Stream the next 8-byte spawn record from the stage bank into DP.
  lda SPAWN_PTR
  sta DMA_SRC
  sep #$20
  lda STAGE_BANK
  sta DMA_SRC+2
  rep #$20
  lda #$0008
  sta DMA_LEN
  lda #SPAWN_REC
  sta TMP_W0
  jsr copy_to_wram
  lda SPAWN_REC
  and #$00FF
  bne pl_spawn_has
  brl pl_spawn_done
pl_spawn_has:
  cmp #$0006
  bne pl_spawn_not_start
  brl pl_spawn_start
pl_spawn_not_start:
  ; store active entity record (pixel coords -> 3-bit fixed point)
  sta ENT_BASE,x
  lda SPAWN_REC+2
  asl a
  asl a
  asl a
  sta ENT_BASE+2,x
  lda SPAWN_REC+4
  asl a
  asl a
  asl a
  sta ENT_BASE+4,x
  lda SPAWN_REC+6
  sta ENT_BASE+14,x
  lda ENT_BASE,x
  cmp #$0001
  bne pl_chk_spiker
  lda #$0004
  bra pl_store_vx
pl_chk_spiker:
  cmp #$0002
  bne pl_chk_custom
  lda #$0006
  bra pl_store_vx
pl_chk_custom:
  cmp #$0013
  bcc pl_vx_zero
  cmp #$0018
  bcs pl_vx_zero
  lda #$0004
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
  cmp #$000C
  beq pl_init_bouncer
  cmp #$000D
  beq pl_init_flyer
  cmp #$000E
  beq pl_init_hopper
  cmp #$000F
  beq pl_init_spitter
  cmp #$0010
  beq pl_init_charger
  cmp #$0011
  beq pl_init_phantom
  cmp #$0012
  beq pl_init_bomber
  cmp #$0007
  bne pl_spawn_advance
  jsr init_moving_platform
  bra pl_spawn_advance
pl_init_bouncer:
  jsr init_bouncer
  bra pl_spawn_advance
pl_init_flyer:
  jsr init_flyer
  bra pl_spawn_advance
pl_init_hopper:
  jsr init_hopper
  bra pl_spawn_advance
pl_init_spitter:
  jsr init_spitter
  bra pl_spawn_advance
pl_init_charger:
  jsr init_charger
  bra pl_spawn_advance
pl_init_phantom:
  jsr init_phantom
  bra pl_spawn_advance
pl_init_bomber:
  jsr init_bomber
pl_spawn_advance:
  txa
  clc
  adc #$0010
  tax
  bra pl_spawn_next
pl_spawn_start:
  lda SPAWN_REC+2
  asl a
  asl a
  asl a
  sta START_X
  lda SPAWN_REC+4
  asl a
  asl a
  asl a
  sta START_Y
pl_spawn_next:
  lda SPAWN_PTR
  clc
  adc #$0008
  sta SPAWN_PTR
  brl pl_spawn_loop
pl_spawn_done:
  stx ENT_END
  lda START_X
  sta RESP_X
  lda START_Y
  sta RESP_Y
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
  sta PL_ANIM_FRM
  sta PL_ANIM_TMR
  jsr update_camera
  jsr stream_rebuild
  lda #$0000
  sta REBUILD_PHASE
  sta SPIKE_UP
  sta SPIKE_PENDING
  lda #SPIKE_DOWN_TIME
  sta SPIKE_TMR
  jsr upload_spike_frame
  jsr save_entity_snapshot
  rts

; Keep a copy of the freshly initialised entity table in upper WRAM so every
; enemy can return to its starting spot after the hero loses a life.
save_entity_snapshot:
  rep #$30
  phb
  sep #$20
  lda #$7E
  pha
  plb
  rep #$30
  ldx #$0000
ses_loop:
  cpx ENT_END
  beq ses_done
  lda ENT_BASE,x
  sta ENT_SNAP,x
  inx
  inx
  bra ses_loop
ses_done:
  plb
  rts

; Bouncer: hop upward from the marker row and rebound forever.
init_bouncer:
  rep #$30
  lda ENT_BASE+4,x
  sta ENT_BASE+10,x
  lda #$FFE4            ; -28 units: about a 3-tile hop with gravity 1
  sta ENT_BASE+8,x
  rts

; Flyer: diagonal flight in a bounded rectangle around its marker.
init_flyer:
  rep #$30
  lda ENT_BASE+2,x
  sta ENT_BASE+10,x     ; anchor x
  lda ENT_BASE+4,x
  sta ENT_BASE+12,x     ; anchor y
  lda #$000C            ; 1.5 px/frame horizontally
  sta ENT_BASE+6,x
  lda #$0009            ; ~1.1 px/frame vertically
  sta ENT_BASE+8,x
  rts

; Hopper: leaps along its placement row, turning at walls and ledges.
init_hopper:
  rep #$30
  lda #$0008            ; 1 px/frame
  sta ENT_BASE+6,x
  lda #$FFE4            ; -28 units: about a 3-tile hop with gravity 1
  sta ENT_BASE+8,x
  lda ENT_BASE+4,x
  sta ENT_BASE+10,x     ; baseline y
  rts

; Spitter: stationary; winds up a shot every few seconds.
init_spitter:
  rep #$30
  lda #$0000
  sta ENT_BASE+6,x
  sta ENT_BASE+8,x
  sta ENT_BASE+12,x     ; fire timer
  rts

; Charger: starts at a slow walking pace until the hero comes near.
init_charger:
  rep #$30
  lda #$0004            ; slow patrol
  sta ENT_BASE+6,x
  lda #$0000
  sta ENT_BASE+8,x
  rts

; Phantom: drifts toward the hero on both axes.
init_phantom:
  rep #$30
  lda #$0000
  sta ENT_BASE+6,x
  sta ENT_BASE+8,x
  rts

; Bomber: horizontal flight anchor and bomb-drop timer.
init_bomber:
  rep #$30
  lda ENT_BASE+2,x
  sta ENT_BASE+10,x     ; anchor x
  lda #$000C            ; 1.5 px/frame
  sta ENT_BASE+6,x
  lda #$0000
  sta ENT_BASE+8,x      ; drop timer
  sta ENT_BASE+12,x
  rts

; Configure a moving platform entity from its packed extra word:
; bits 0-3 distance tiles, bit 4 vertical, bits 5-6 speed (0 slow, 1 normal, 2 fast).
; X = entity offset.
init_moving_platform:
  rep #$30
  lda #$0001
  sta MOVERS_FLAG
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
  lda #$0008
  bra imp_speed_ready
imp_speed_slow:
  lda #$0004
  bra imp_speed_ready
imp_speed_normal:
  lda #$0006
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
  sta TMP_W1
  lda ENT_BASE+14,x
  and #$0010
  bne imp_vertical
  ; horizontal shuttle between marker x and x + distance (clamped to 0x9F80)
  lda ENT_BASE+2,x
  sta ENT_BASE+10,x
  clc
  adc TMP_W1
  bcs imp_h_clamp
  cmp #$9F81
  bcc imp_h_ok
imp_h_clamp:
  lda #$9F80
imp_h_ok:
  sta ENT_BASE+12,x
  lda TMP_W0
  sta ENT_BASE+6,x
  lda #$0000
  sta ENT_BASE+8,x
  rts
imp_vertical:
  ; vertical shuttle between marker y and y + distance (clamped to 0x0780)
  lda ENT_BASE+4,x
  sta ENT_BASE+10,x
  clc
  adc TMP_W1
  bcs imp_v_clamp
  cmp #$0781
  bcc imp_v_ok
imp_v_clamp:
  lda #$0780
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
; Collision map is column-major: index = col * 16 + row. Gameplay runs with
; DBR = $7E so the upper-WRAM map is addressed directly with no bank switch.
get_collision:
  rep #$20
  lda TMP_ROW
  cmp #$0010
  bcs gc_outside
  lda TMP_COL
  cmp #$0140
  bcs gc_outside
  lda TMP_COL
  asl a
  asl a
  asl a
  asl a
  clc
  adc TMP_ROW
  tax
  lda STAGE_COLL,x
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
  lda MOVERS_FLAG
  beq ump_done
  ldx #$0000
  cpx ENT_END
  beq ump_done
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
  cpx ENT_END
  bne ump_loop
ump_done:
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
  adc #$0070
  sec
  sbc ENT_BASE+4,x
  bcs mop_feet_pos
  eor #$FFFF
  inc a
mop_feet_pos:
  cmp #$0010
  bcs mop_ride_done
  ; horizontal overlap
  lda PL_X
  sec
  sbc ENT_BASE+2,x
  bcc mop_x_left
  cmp #$0080
  bcs mop_ride_done
  bra mop_riding
mop_x_left:
  eor #$FFFF
  inc a
  cmp #$0060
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
  lda MOVERS_FLAG
  bne cpl_movers
  lda #$0000
  rts
cpl_movers:
  ldx #$0000
  cpx ENT_END
  bne cpl_start
  lda #$0000
  rts
cpl_start:
  lda PL_Y
  clc
  adc #$0070
  sta TMP_W0
  sec
  sbc PL_VY
  sta TMP_W1
cpl_loop:
  lda ENT_BASE,x
  and #$00FF
  cmp #$0007
  bne cpl_next
  lda PL_X
  sec
  sbc ENT_BASE+2,x
  bcc cpl_x_left
  cmp #$0080
  bcs cpl_next
  bra cpl_x_ok
cpl_x_left:
  eor #$FFFF
  inc a
  cmp #$0060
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
  sbc #$0070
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
  cpx ENT_END
  bne cpl_loop
  lda #$0000
  rts

; ---------------------------------------------------------------------------
; Player physics (3-bit fractional coordinates; 1 px = 8 units, 1 tile = 128 units)
; ---------------------------------------------------------------------------
update_camera:
  rep #$30
  lda PL_X
  lsr a
  lsr a
  lsr a
  sta PL_PX
  lda PL_Y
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
  cmp #$1301
  bcc uc_ok
  lda #$1300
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
  cmp #$9FA0
  bcc mpx_right_ok
  lda #$9FA0
mpx_right_ok:
  sta PL_X
  lda PL_X
  clc
  adc #$005F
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
  sta TMP_ROW
  jsr cell_solid
  bne mpx_hit_right
  lda PL_Y
  clc
  adc #$006F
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
  sec
  sbc #$0060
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
  sta TMP_COL
  lda PL_Y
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
  adc #$006F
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
  adc #$006F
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
  sta TMP_COL
  jsr cell_solid
  bne mpy_land
  lda PL_X
  clc
  adc #$005F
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
  sec
  sbc #$0070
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
  sta TMP_ROW
  lda PL_X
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
  adc #$005F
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
  jsr get_collision
  and #$0004            ; coin block?
  sta TMP_FLAG
  lda TMP_ROW
  inc a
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
  lda TMP_FLAG
  beq mpy_done
  jsr hit_coin_block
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
  ; Start the death sequence: freeze gameplay, pop the hero upward and play
  ; the death jingle. update_dying finishes with a respawn or GAME OVER.
  lda #STATE_DEAD
  sta GAME_STATE
  lda #DEATH_FRAMES
  sta DEATH_TMR
  lda #$FFC0            ; -8 px/frame hop before gravity takes over
  sta PL_VY
  lda PL_Y
  cmp #$0700            ; already below the screen (pit fall): just keep falling
  bcc hp_hop_ok
  lda #$0080
  sta PL_VY
hp_hop_ok:
  lda #$0000
  sta PL_VX
  sta PL_INV
  sta PL_ANIM_FRM
  sta PL_ANIM_TMR
  lda #SFX_DEATH
  jsr sfx_play
  jsr music_fade
hp_done:
  rts

; Death sequence frame update: the hero tumbles up and off the screen while
; DEATH_TMR counts down, then respawns at the last checkpoint or shows GAME OVER.
update_dying:
  rep #$30
  lda PL_VY
  clc
  adc #$0002
  sta PL_VY
  lda PL_Y
  clc
  adc PL_VY
  sta PL_Y
  lda DEATH_TMR
  dec a
  sta DEATH_TMR
  bne ud_done
  lda HEALTH
  bne ud_respawn
  lda #STATE_OVER
  sta GAME_STATE
  rts
ud_respawn:
  jsr respawn_enemies
  lda #$005A
  sta PL_INV
  lda RESP_X
  sta PL_X
  lda RESP_Y
  sta PL_Y
  lda #$0000
  sta PL_VX
  sta PL_VY
  sta PL_GROUND
  sta PL_ANIM_FRM
  sta PL_ANIM_TMR
  lda #STATE_PLAY
  sta GAME_STATE
  jsr update_camera
  jsr rebuild_begin
  jsr music_play
ud_done:
  rts

; Bring every enemy back to the state it had when the stage loaded and clear
; enemy shots and bombs. Runs when the hero respawns after losing a life.
respawn_enemies:
  rep #$30
  phb
  sep #$20
  lda #$7E
  pha
  plb
  rep #$30
  ldx #$0000
rse_loop:
  cpx ENT_END
  beq rse_clear_proj
  lda ENT_SNAP,x
  and #$00FF
  cmp #$0001
  beq rse_restore
  cmp #$0002
  beq rse_restore
  cmp #$000C
  bcc rse_next
  cmp #$0018
  bcs rse_next
rse_restore:
  lda ENT_SNAP,x
  sta ENT_BASE,x
  lda ENT_SNAP+2,x
  sta ENT_BASE+2,x
  lda ENT_SNAP+4,x
  sta ENT_BASE+4,x
  lda ENT_SNAP+6,x
  sta ENT_BASE+6,x
  lda ENT_SNAP+8,x
  sta ENT_BASE+8,x
  lda ENT_SNAP+10,x
  sta ENT_BASE+10,x
  lda ENT_SNAP+12,x
  sta ENT_BASE+12,x
  lda ENT_SNAP+14,x
  sta ENT_BASE+14,x
rse_next:
  txa
  clc
  adc #$0010
  tax
  bra rse_loop
rse_clear_proj:
  lda #$0000
  ldx #$0000
rse_zero_proj:
  sta PROJ_BASE,x
  inx
  inx
  cpx #$0080
  bne rse_zero_proj
  plb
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
  sta TMP_W0
  lda ENT_BASE+4,x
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
  ; moving right: cell at right edge = (x + 14 px) >> 7
  lda ENT_BASE+2,x
  clc
  adc #$0070
  bra pe_col_ready
pe_left:
  ; moving left: cell just left of the hitbox = (x + 15 units) >> 7
  lda ENT_BASE+2,x
  clc
  adc #$000F
pe_col_ready:
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  ; wall check at top row of the entity hitbox (2 px down)
  lda ENT_BASE+4,x
  clc
  adc #$0010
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
  ; wall check at bottom row of the entity hitbox (16 px-1)
  lda ENT_BASE+4,x
  clc
  adc #$007F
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
  adc #$007F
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
  adc #$0040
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

; Bouncer: gravity hop that rebounds from its marker baseline forever.
update_bouncer:
  rep #$30
  lda ENT_BASE+8,x
  clc
  adc #$0001
  sta ENT_BASE+8,x
  lda ENT_BASE+4,x
  clc
  adc ENT_BASE+8,x
  sta ENT_BASE+4,x
  bmi ub_hit_top
  cmp ENT_BASE+10,x
  bcc ub_done
  lda ENT_BASE+10,x
  sta ENT_BASE+4,x
  lda #$FFE4
  sta ENT_BASE+8,x
  bra ub_done
ub_hit_top:
  lda #$0000
  sta ENT_BASE+4,x
  sta ENT_BASE+8,x
ub_done:
  rts

; Flyer: glide horizontally and vertically, bouncing within 3x1.5 tiles of
; its marker while ignoring terrain.
update_flyer:
  rep #$30
  lda ENT_BASE+6,x
  bmi uf_x_left
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  sta ENT_BASE+2,x
  bra uf_x_check
uf_x_left:
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  bcs uf_x_left_ok
  lda #$0000
  sta ENT_BASE+2,x
  bra uf_x_reverse
uf_x_left_ok:
  sta ENT_BASE+2,x
uf_x_check:
  lda ENT_BASE+2,x
  sec
  sbc ENT_BASE+10,x
  bmi uf_x_neg
  cmp #$0181
  bcc uf_x_done
  bra uf_x_reverse
uf_x_neg:
  eor #$FFFF
  inc a
  cmp #$0181
  bcc uf_x_done
uf_x_reverse:
  lda ENT_BASE+6,x
  eor #$FFFF
  inc a
  sta ENT_BASE+6,x
uf_x_done:
  lda ENT_BASE+8,x
  bmi uf_y_up
  lda ENT_BASE+4,x
  clc
  adc ENT_BASE+8,x
  sta ENT_BASE+4,x
  bra uf_y_check
uf_y_up:
  lda ENT_BASE+4,x
  clc
  adc ENT_BASE+8,x
  bcs uf_y_up_ok
  lda #$0000
  sta ENT_BASE+4,x
  bra uf_y_reverse
uf_y_up_ok:
  sta ENT_BASE+4,x
uf_y_check:
  lda ENT_BASE+4,x
  sec
  sbc ENT_BASE+12,x
  bmi uf_y_neg
  cmp #$00C1
  bcc uf_y_done
  bra uf_y_reverse
uf_y_neg:
  eor #$FFFF
  inc a
  cmp #$00C1
  bcc uf_y_done
uf_y_reverse:
  lda ENT_BASE+8,x
  eor #$FFFF
  inc a
  sta ENT_BASE+8,x
uf_y_done:
  rts

; Hopper: bounces continuously while patrolling its row, reversing at walls
; and ledges before it can hop out of its platform.
update_hopper:
  rep #$30
  stx ENT_OFF
  lda ENT_BASE+6,x
  bmi uh_left
  lda ENT_BASE+2,x
  clc
  adc #$0070
  bra uh_col_ready
uh_left:
  lda ENT_BASE+2,x
  clc
  adc #$000F
uh_col_ready:
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  lda ENT_BASE+10,x
  clc
  adc #$0010
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  bne uh_reverse
  ldx ENT_OFF
  lda ENT_BASE+10,x
  clc
  adc #$0080
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  bne uh_move
uh_reverse:
  ldx ENT_OFF
  lda ENT_BASE+6,x
  eor #$FFFF
  inc a
  sta ENT_BASE+6,x
uh_move:
  ldx ENT_OFF
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  sta ENT_BASE+2,x
  lda ENT_BASE+8,x
  clc
  adc #$0001
  sta ENT_BASE+8,x
  lda ENT_BASE+4,x
  clc
  adc ENT_BASE+8,x
  sta ENT_BASE+4,x
  bmi uh_top
  cmp ENT_BASE+10,x
  bcc uh_done
  lda ENT_BASE+10,x
  sta ENT_BASE+4,x
  lda #$FFE4
  sta ENT_BASE+8,x
  bra uh_done
uh_top:
  lda #$0000
  sta ENT_BASE+4,x
  lda #$FFE4
  sta ENT_BASE+8,x
uh_done:
  ldx ENT_OFF
  rts

; Spitter: every 3 seconds it spits a slow shot toward the hero's side.
update_spitter:
  rep #$30
  lda ENT_BASE+12,x
  inc a
  sta ENT_BASE+12,x
  cmp #$00B4
  bcc usp_done
  lda #$0000
  sta ENT_BASE+12,x
  lda ENT_BASE+2,x
  clc
  adc #$0020
  sta TMP_W0
  lda ENT_BASE+4,x
  clc
  adc #$0028
  sta TMP_W1
  lda PL_X
  sec
  sbc ENT_BASE+2,x
  bmi usp_fire_left
  lda #$000A            ; 1.25 px/frame right
  sta TMP_W2
  bra usp_fire
usp_fire_left:
  lda #$FFF6            ; -10: 1.25 px/frame left
  sta TMP_W2
usp_fire:
  jsr spawn_projectile
  lda #SFX_SHOT
  jsr sfx_play
  ldx ENT_OFF
usp_done:
  rts

; Charger: patrols slowly and breaks into a charge toward the hero when they
; are within seven tiles horizontally and three tiles vertically.
update_charger:
  rep #$30
  stx ENT_OFF
  lda PL_Y
  sec
  sbc ENT_BASE+4,x
  bpl uc_dy_ready
  eor #$FFFF
  inc a
uc_dy_ready:
  cmp #$0180
  bcs uc_patrol
  lda PL_X
  sec
  sbc ENT_BASE+2,x
  bmi uc_dx_neg
  cmp #$0380
  bcs uc_patrol
  lda #$0012            ; 2.25 px/frame right charge
  sta ENT_BASE+6,x
  bra uc_move
uc_dx_neg:
  eor #$FFFF
  inc a
  cmp #$0380
  bcs uc_patrol
  lda #$FFEE            ; -18: 2.25 px/frame left charge
  sta ENT_BASE+6,x
  bra uc_move
uc_patrol:
  lda ENT_BASE+6,x
  bmi uc_patrol_left
  beq uc_move
  lda #$0004
  sta ENT_BASE+6,x
  bra uc_move
uc_patrol_left:
  lda #$FFFC
  sta ENT_BASE+6,x
uc_move:
  ldx ENT_OFF
  jsr patrol_entity
  ldx ENT_OFF
  rts

; Phantom: floats through terrain straight toward the hero at a slow drift.
update_phantom:
  rep #$30
  lda PL_X
  sec
  sbc ENT_BASE+2,x
  beq ugh_x_done
  bmi ugh_x_left
  lda ENT_BASE+2,x
  clc
  adc #$0006
  cmp #$9F80
  bcc ugh_x_store
  lda #$9F80
  bra ugh_x_store
ugh_x_left:
  lda ENT_BASE+2,x
  sec
  sbc #$0006
  bcs ugh_x_store
  lda #$0000
ugh_x_store:
  sta ENT_BASE+2,x
ugh_x_done:
  lda PL_Y
  sec
  sbc ENT_BASE+4,x
  beq ugh_y_done
  bmi ugh_y_up
  lda ENT_BASE+4,x
  clc
  adc #$0006
  cmp #$0780
  bcc ugh_y_store
  lda #$0780
  bra ugh_y_store
ugh_y_up:
  lda ENT_BASE+4,x
  sec
  sbc #$0006
  bcs ugh_y_store
  lda #$0000
ugh_y_store:
  sta ENT_BASE+4,x
ugh_y_done:
  rts

; Bomber: beats back and forth horizontally around its marker and drops a
; falling bomb every 80 frames.
update_bomber:
  rep #$30
  lda ENT_BASE+6,x
  bmi ubm_left
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  cmp #$9F80
  bcc ubm_x_store
  lda #$9F80
  sta ENT_BASE+2,x
  lda ENT_BASE+6,x
  eor #$FFFF
  inc a
  sta ENT_BASE+6,x
  bra ubm_x_done
ubm_left:
  lda ENT_BASE+2,x
  clc
  adc ENT_BASE+6,x
  bcs ubm_left_ok
  lda #$0000
  sta ENT_BASE+2,x
  lda #$000C
  sta ENT_BASE+6,x
  bra ubm_x_done
ubm_left_ok:
  sta ENT_BASE+2,x
ubm_x_store:
  lda ENT_BASE+2,x
  sec
  sbc ENT_BASE+10,x
  bmi ubm_x_neg
  cmp #$0201
  bcc ubm_x_done
  bra ubm_x_flip
ubm_x_neg:
  eor #$FFFF
  inc a
  cmp #$0201
  bcc ubm_x_done
ubm_x_flip:
  lda ENT_BASE+6,x
  eor #$FFFF
  inc a
  sta ENT_BASE+6,x
ubm_x_done:
  lda ENT_BASE+8,x
  inc a
  sta ENT_BASE+8,x
  cmp #$0050
  bcc ubm_done
  lda #$0000
  sta ENT_BASE+8,x
  lda ENT_BASE+2,x
  clc
  adc #$0020
  sta TMP_W0
  lda ENT_BASE+4,x
  clc
  adc #$0060
  sta TMP_W1
  lda #$0000            ; zero horizontal speed marks a falling bomb
  sta TMP_W2
  jsr spawn_projectile
  lda #SFX_SHOT
  jsr sfx_play
  ldx ENT_OFF
ubm_done:
  rts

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
  bne uoe_chk10
  brl uoe_turret
uoe_chk10:
  cmp #$000A
  bne uoe_chk11
  brl uoe_checkpoint
uoe_chk11:
  cmp #$000B
  bne uoe_chk12
  brl uoe_blaster
uoe_chk12:
  cmp #$000C
  bne uoe_chk13
  brl uoe_bouncer_enemy
uoe_chk13:
  cmp #$000D
  bne uoe_chk14
  brl uoe_flyer_enemy
uoe_chk14:
  cmp #$000E
  bne uoe_chk15
  brl uoe_hopper_enemy
uoe_chk15:
  cmp #$000F
  bne uoe_chk16
  brl uoe_spitter_enemy
uoe_chk16:
  cmp #$0010
  bne uoe_chk17
  brl uoe_charger_enemy
uoe_chk17:
  cmp #$0011
  bne uoe_chk18
  brl uoe_phantom_enemy
uoe_chk18:
  cmp #$0012
  bne uoe_chk3
  brl uoe_bomber_enemy
uoe_chk3:
  cmp #$0003
  bne uoe_chk4
  brl uoe_collect
uoe_chk4:
  cmp #$0004
  bne uoe_chk5
  brl uoe_collect
uoe_chk5:
  cmp #$0005
  bne uoe_enemy_start
  brl uoe_goal
uoe_enemy_start:
  ; patrol enemy
  jsr patrol_entity
  bra uoe_enemy_after_move
uoe_bouncer_enemy:
  jsr update_bouncer
  bra uoe_enemy_after_move
uoe_flyer_enemy:
  jsr update_flyer
  bra uoe_enemy_after_move
uoe_hopper_enemy:
  jsr update_hopper
  bra uoe_enemy_after_move
uoe_spitter_enemy:
  jsr update_spitter
  bra uoe_enemy_after_move
uoe_charger_enemy:
  jsr update_charger
  bra uoe_enemy_after_move
uoe_phantom_enemy:
  jsr update_phantom
  bra uoe_enemy_after_move
uoe_bomber_enemy:
  jsr update_bomber
uoe_enemy_after_move:
  ldx ENT_OFF
  jsr ent_touch_player
  bne uoe_enemy_touch
  rts
uoe_enemy_touch:
  ; A stomp only counts when the hero came down onto the enemy from above.
  ; Landing on solid ground on the same frame clears PL_VY, so check whether
  ; the hero actually descended this frame and whether his feet are still in
  ; the enemy's upper part; anything else is a side or underside hit.
  lda PL_FALLING
  beq uoe_hurt
  lda ENT_BASE+4,x
  lsr a
  lsr a
  lsr a
  clc
  adc #$000A            ; feet must be within the enemy's top 10 px
  sta TMP_W0
  lda PL_PY
  clc
  adc #$000E            ; hero's feet (hitbox is 14 px tall)
  cmp TMP_W0
  bcs uoe_hurt
  ; stomp: deactivate, score, bounce
  lda #$0000
  sta ENT_BASE,x
  lda TMP_TILE
  cmp #$0001
  beq uoe_stomp_100
  cmp #$000D
  beq uoe_stomp_150
  cmp #$000F
  beq uoe_stomp_250
  cmp #$0011
  beq uoe_stomp_250
  cmp #$0002
  beq uoe_stomp_200
  cmp #$000C
  beq uoe_stomp_200
  cmp #$000E
  beq uoe_stomp_200
  cmp #$0010
  beq uoe_stomp_300
  cmp #$0012
  beq uoe_stomp_300
  lda #$0100
  bra uoe_stomp_score
uoe_stomp_100:
  lda #$0100
  bra uoe_stomp_score
uoe_stomp_150:
  lda #$0150
  bra uoe_stomp_score
uoe_stomp_200:
  lda #$0200
  bra uoe_stomp_score
uoe_stomp_250:
  lda #$0250
  bra uoe_stomp_score
uoe_stomp_300:
  lda #$0300
uoe_stomp_score:
  jsr add_score
  lda #$FFEC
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
  lda #$FFC0
  bra uoe_spring_set
uoe_spring_low:
  lda #$FFC8
  bra uoe_spring_set
uoe_spring_high:
  lda #$FFB4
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
uoe_checkpoint:
  rep #$30
  lda ENT_BASE+12,x
  bne uoe_cp_done
  jsr ent_touch_player
  beq uoe_cp_done
  ; claim it: clear every checkpoint, then light this one as the respawn point
  ldy #$0000
uoe_cp_clear:
  cpy ENT_END
  beq uoe_cp_cleared
  lda ENT_BASE,y
  and #$00FF
  cmp #$000A
  bne uoe_cp_clear_next
  lda #$0000
  sta ENT_BASE+12,y
uoe_cp_clear_next:
  tya
  clc
  adc #$0010
  tay
  bra uoe_cp_clear
uoe_cp_cleared:
  ldx ENT_OFF
  lda #$0001
  sta ENT_BASE+12,x
  lda ENT_BASE+2,x
  sta RESP_X
  lda ENT_BASE+4,x
  sta RESP_Y
uoe_cp_done:
  ldx ENT_OFF
  rts
uoe_blaster:
  jsr ent_touch_player
  beq uoe_blaster_done
  lda #$0000
  sta ENT_BASE,x
  lda #$0001
  sta HERO_SHOOT
  lda #$0200
  jsr add_score
  lda #SFX_COIN
  jsr sfx_play
uoe_blaster_done:
  rts

; Fire a slow projectile from turret entity X according to its facing config.
turret_fire:
  rep #$30
  lda ENT_BASE+2,x
  clc
  adc #$0020
  sta TMP_W0
  lda ENT_BASE+4,x
  clc
  adc #$0020
  sta TMP_W1
  lda ENT_BASE+14,x
  and #$0003
  beq tf_left
  cmp #$0001
  beq tf_right
  lda #$0005
  sta TMP_W2
  jsr spawn_projectile
  lda #$FFFB
  sta TMP_W2
  jsr spawn_projectile
  bra tf_sound
tf_left:
  lda #$FFFB
  sta TMP_W2
  jsr spawn_projectile
  bra tf_sound
tf_right:
  lda #$0005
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

; Knock a coin out of a Coin Block tile (TMP_COL/TMP_ROW) and award it.
; Each block holds a finite number of coins (bits 3-7 of its collision byte);
; once they are spent the block still bonks but gives nothing.
hit_coin_block:
  rep #$30
  lda TMP_COL
  asl a
  asl a
  asl a
  asl a
  clc
  adc TMP_ROW
  tax
  sep #$20
  lda STAGE_COLL,x
  and #$F8              ; coins left in this block
  beq hcb_empty
  sec
  sbc #$08
  sta TMP_FLAG
  lda STAGE_COLL,x
  and #$07
  ora TMP_FLAG
  sta STAGE_COLL,x
  rep #$20
  ldy #$0000
hcb_find:
  lda POP_BASE+6,y
  beq hcb_free
  tya
  clc
  adc #$0008
  tay
  cpy #$0040
  bne hcb_find
  bra hcb_score
hcb_free:
  lda TMP_COL
  asl a
  asl a
  asl a
  asl a
  sta POP_BASE,y          ; block x pixel
  lda TMP_ROW
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  asl a
  sta POP_BASE+2,y        ; starts hidden behind the block and rises out of its top
  lda #$FFE0              ; pop upward at 4 px/frame
  sta POP_BASE+4,y
  lda #$0022              ; 34 frames: arc up and back to the block top
  sta POP_BASE+6,y
hcb_score:
  lda #$0010
  jsr add_score
  lda #SFX_COIN
  jsr sfx_play
  rts
hcb_empty:
  rep #$20
  rts

; Advance popped coins: rise, fall under gravity and vanish.
update_pop_coins:
  rep #$30
  ldx #$0000
upc_loop:
  lda POP_BASE+6,x
  beq upc_next
  dec a
  sta POP_BASE+6,x
  beq upc_next
  lda POP_BASE+2,x
  clc
  adc POP_BASE+4,x
  sta POP_BASE+2,x
  lda POP_BASE+4,x
  clc
  adc #$0002
  sta POP_BASE+4,x
upc_next:
  inx
  inx
  inx
  inx
  inx
  inx
  inx
  inx
  cpx #$0040
  bne upc_loop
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
  beq upj_fall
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
  bra upj_check
upj_fall:
  lda PROJ_BASE+2,x
  clc
  adc #$000C            ; 1.5 px/frame downward
  sta PROJ_BASE+2,x
  cmp #$0780
  bcs upj_kill
upj_check:
  ldx PROJ_PTR
  lda PROJ_BASE,x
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
  sta TMP_W0
  lda PROJ_BASE+2,x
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

; ---------------------------------------------------------------------------
; Hero blaster power-up
; ---------------------------------------------------------------------------
; Fire with Y while the blaster is armed. Four 8x8 bullets can be in flight;
; each travels at 4 px/frame for up to 90 frames.
update_hero_shooting:
  rep #$30
  lda PL_FIRE_TMR
  beq uhs_timer_ok
  dec PL_FIRE_TMR
uhs_timer_ok:
  lda HERO_SHOOT
  beq uhs_done
  lda PL_FIRE_TMR
  bne uhs_done
  lda JOY_W
  and #PAD_Y
  beq uhs_done
  ldy #$0000
uhs_find:
  lda BULLET_BASE+6,y
  beq uhs_fire
  tya
  clc
  adc #$0008
  tay
  cpy #$0020
  bne uhs_find
  rts
uhs_fire:
  lda PL_Y
  clc
  adc #$0038
  sta BULLET_BASE+2,y
  lda PL_FACING
  bne uhs_fire_left
  lda PL_X
  clc
  adc #$0058
  sta BULLET_BASE,y
  lda #$0020
  sta BULLET_BASE+4,y
  bra uhs_fired
uhs_fire_left:
  lda PL_X
  sec
  sbc #$0010
  bcs uhs_left_ok
  lda #$0000
uhs_left_ok:
  sta BULLET_BASE,y
  lda #$FFE0
  sta BULLET_BASE+4,y
uhs_fired:
  lda #$005A
  sta BULLET_BASE+6,y
  lda #$000C
  sta PL_FIRE_TMR
  lda #SFX_SHOT
  jsr sfx_play
uhs_done:
  rts

; Advance hero bullets, fizzling on solid tiles or enemies.
update_hero_bullets:
  rep #$30
  lda #$0000
  sta HB_PTR
uhb_loop:
  ldx HB_PTR
  lda BULLET_BASE+6,x
  beq uhb_next
  dec a
  sta BULLET_BASE+6,x
  beq uhb_next
  lda BULLET_BASE+4,x
  bmi uhb_move_left
  lda BULLET_BASE,x
  clc
  adc BULLET_BASE+4,x
  bcs uhb_kill
  bra uhb_moved
uhb_move_left:
  lda BULLET_BASE,x
  clc
  adc BULLET_BASE+4,x
  bcc uhb_kill
uhb_moved:
  sta BULLET_BASE,x
  cmp #$9F80
  bcs uhb_kill
  lda BULLET_BASE,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_COL
  lda BULLET_BASE+2,x
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr cell_solid
  bne uhb_kill
  ldx HB_PTR
  jsr bullet_hits_entity
  bne uhb_kill
  bra uhb_next
uhb_kill:
  ldx HB_PTR
  lda #$0000
  sta BULLET_BASE+6,x
uhb_next:
  lda HB_PTR
  clc
  adc #$0008
  sta HB_PTR
  cmp #$0020
  bne uhb_loop
  rts

; bullet_hits_entity: X = bullet offset -> A16 = 1 and destroys a struck
; enemy or turret. Other markers are ignored.
bullet_hits_entity:
  rep #$30
  lda BULLET_BASE,x
  sta TMP_W2
  lda BULLET_BASE+2,x
  sta TMP_W3
  ldy #$0000
  cpy ENT_END
  bne bhe_loop
  lda #$0000
  rts
bhe_loop:
  lda ENT_BASE,y
  and #$00FF
  bne bhe_nonzero
  brl bhe_next
bhe_nonzero:
  cmp #$0001
  beq bhe_check
  cmp #$0002
  beq bhe_check
  cmp #$0009
  beq bhe_check
  cmp #$000C
  beq bhe_check
  cmp #$000D
  beq bhe_check
  cmp #$000E
  beq bhe_check
  cmp #$000F
  beq bhe_check
  cmp #$0010
  beq bhe_check
  cmp #$0011
  beq bhe_check
  cmp #$0012
  beq bhe_check
  cmp #$0013
  bcc bhe_not_enemy
  cmp #$0018
  bcs bhe_not_enemy
  brl bhe_check
bhe_not_enemy:
  brl bhe_next
bhe_check:
  lda TMP_W2
  sec
  sbc ENT_BASE+2,y
  bcs bhe_x_right
  eor #$FFFF
  inc a
  cmp #$0040
  bcc bhe_x_ok
  brl bhe_next
bhe_x_right:
  cmp #$0080
  bcc bhe_x_ok
  brl bhe_next
bhe_x_ok:
  lda TMP_W3
  sec
  sbc ENT_BASE+4,y
  bcs bhe_y_down
  eor #$FFFF
  inc a
  cmp #$0040
  bcc bhe_y_ok
  brl bhe_next
bhe_y_down:
  cmp #$0080
  bcc bhe_y_ok
  brl bhe_next
bhe_y_ok:
  lda ENT_BASE,y
  and #$00FF
  sta TMP_TILE
  lda #$0000
  sta ENT_BASE,y
  lda TMP_TILE
  cmp #$0001
  beq bhe_score_100
  cmp #$000D
  beq bhe_score_150
  cmp #$000F
  beq bhe_score_250
  cmp #$0011
  beq bhe_score_250
  cmp #$0010
  beq bhe_score_300
  cmp #$0012
  beq bhe_score_300
  lda #$0200
  bra bhe_score_add
bhe_score_250:
  lda #$0250
  bra bhe_score_add
bhe_score_300:
  lda #$0300
  bra bhe_score_add
bhe_score_150:
  lda #$0150
  bra bhe_score_add
bhe_score_100:
  lda #$0100
bhe_score_add:
  jsr add_score
  lda #SFX_HIT
  jsr sfx_play
  lda #$0001
  rts
bhe_next:
  tya
  clc
  adc #$0010
  tay
  cpy ENT_END
  beq bhe_done
  brl bhe_loop
bhe_done:
  lda #$0000
  rts

update_entities:
  rep #$30
  ldx #$0000
  cpx ENT_END
  bne ue_loop
  rts
ue_loop:
  stx ENT_OFF
  lda ENT_BASE,x
  and #$00FF
  beq ue_next
  ; Skip entities well outside the camera window until they come near.
  lda ENT_BASE+2,x
  lsr a
  lsr a
  lsr a
  sec
  sbc CAM_X
  bmi ue_off_left
  cmp #$0120
  bcs ue_next
  bra ue_update
ue_off_left:
  cmp #$FFE0
  bcc ue_next
ue_update:
  jsr update_one_entity
  ldx ENT_OFF
ue_next:
  txa
  clc
  adc #$0010
  tax
  cpx ENT_END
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
  jsr update_pop_coins
  lda GAME_STATE
  cmp #STATE_PLAY
  bne gu_other
  brl update_playing
gu_other:
  cmp #STATE_TITLE
  beq gu_title
  cmp #STATE_WIN
  beq gu_win
  cmp #STATE_DEAD
  beq gu_dead
  ; game over / final ending: wait for Start, A or B, then restart from stage 1
  lda NEW_W
  and #$9080
  beq gu_done
  jsr start_game
  jsr music_play
  rts
gu_dead:
  jsr update_dying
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

; Cycle Spikes between retracted (safe to walk over) and popped up (deadly).
update_spikes:
  rep #$20
  lda SPIKE_TMR
  beq usp_toggle
  dec a
  sta SPIKE_TMR
  rts
usp_toggle:
  lda SPIKE_UP
  eor #$0001
  sta SPIKE_UP
  beq usp_to_down
  lda #SPIKE_UP_TIME
  bra usp_store_tmr
usp_to_down:
  lda #SPIKE_DOWN_TIME
usp_store_tmr:
  sta SPIKE_TMR
  lda #$0001
  sta SPIKE_PENDING
  rts

update_playing:
  rep #$30
  phb
  sep #$20
  lda #$7E
  pha
  plb
  rep #$20
  jsr update_spikes
  jsr update_moving_platforms
  jsr update_hero_shooting
  ; horizontal intent (hold X to sprint faster)
  lda #$0000
  sta PL_VX
  lda JOY_W
  and #PAD_LEFT
  beq up_chk_right
  lda #$FFF4
  sta PL_VX
  lda JOY_W
  and #PAD_X
  beq up_left_ready
  lda #$FFEC
  sta PL_VX
up_left_ready:
  lda #$0001
  sta PL_FACING
  bra up_horiz_ready
up_chk_right:
  lda JOY_W
  and #PAD_RIGHT
  beq up_horiz_ready
  lda #$000C
  sta PL_VX
  lda JOY_W
  and #PAD_X
  beq up_right_ready
  lda #$0014
  sta PL_VX
up_right_ready:
  lda #$0000
  sta PL_FACING
up_horiz_ready:
  ; jump (holding X gives a slightly higher jump)
  lda PL_GROUND
  beq up_no_jump
  lda NEW_W
  and #PAD_JUMP
  beq up_no_jump
  lda #$FFD0
  sta PL_VY
  lda JOY_W
  and #PAD_X
  beq up_jump_set
  lda #$FFCA
  sta PL_VY
up_jump_set:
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
  cmp #$FFF4
  bcs up_jump_held
  lda #$FFF4
  sta PL_VY
up_jump_held:
  ; gravity + terminal velocity
  lda PL_VY
  clc
  adc #$0002
  sta PL_VY
  bmi up_grav_done
  cmp #$0028
  bcc up_grav_done
  lda #$0028
  sta PL_VY
up_grav_done:
  jsr move_player_x
  lda PL_Y
  sta PL_PREV_Y
  lda #$0000
  sta PL_GROUND
  jsr move_player_y
  ; Remember whether the hero descended this frame (a landing zeroes PL_VY).
  lda #$0000
  sta PL_FALLING
  lda PL_Y
  cmp PL_PREV_Y
  bcc up_not_falling
  beq up_not_falling
  lda #$0001
  sta PL_FALLING
up_not_falling:
  ; advance the 3-frame run cycle while moving on the ground
  lda PL_GROUND
  beq up_anim_idle
  lda PL_VX
  beq up_anim_idle
  lda PL_ANIM_TMR
  beq up_anim_next
  dec PL_ANIM_TMR
  bra up_anim_done
up_anim_next:
  lda #$0005
  sta PL_ANIM_TMR
  lda JOY_W
  and #PAD_X
  beq up_anim_advance
  lda #$0003
  sta PL_ANIM_TMR
up_anim_advance:
  lda PL_ANIM_FRM
  inc a
  cmp #$0004
  bcc up_anim_store
  lda #$0001
up_anim_store:
  sta PL_ANIM_FRM
  bra up_anim_done
up_anim_idle:
  lda #$0000
  sta PL_ANIM_FRM
  sta PL_ANIM_TMR
up_anim_done:
  ; falling off the map
  lda PL_Y
  cmp #$07D0
  bcc up_check_hazard
  jsr hurt_player
  bra up_after_hazard
up_check_hazard:
  lda PL_X
  clc
  adc #$0030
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
  adc #$0038
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  lsr a
  sta TMP_ROW
  jsr get_collision
  sta TMP_FLAG
  and #$0002
  beq up_after_hazard
  lda TMP_FLAG
  and #$0080
  beq up_spike_hurt
  lda SPIKE_UP
  beq up_after_hazard
up_spike_hurt:
  jsr hurt_player
up_after_hazard:
  jsr update_camera
  lda GAME_STATE
  cmp #STATE_PLAY
  bne up_done
  jsr update_hero_bullets
  jsr update_entities
  lda GAME_STATE
  cmp #STATE_PLAY
  bne up_done
  jsr update_projectiles
up_done:
  plb
  rts

; ---------------------------------------------------------------------------
; OAM construction
; ---------------------------------------------------------------------------
; When dying the hero still draws (PL_INV is cleared); STATE_OVER hides him.
draw_world:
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
  lda PL_ANIM_FRM
  beq dw_tile_idle
  cmp #$0001
  beq dw_tile_run1
  cmp #$0002
  beq dw_tile_run2
  lda #HERO_RUN3_TILE
  bra dw_tile_ready
dw_tile_run1:
  lda #HERO_RUN1_TILE
  bra dw_tile_ready
dw_tile_run2:
  lda #HERO_RUN2_TILE
  bra dw_tile_ready
dw_tile_idle:
  lda #$0000
dw_tile_ready:
  sta SPR_TILE
  lda #$0030            ; OAM priority 3: in front of high-priority terrain and clouds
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
  cpx ENT_END
  bne dw_ent_loop
  brl dw_ent_done
dw_ent_loop:
  lda ENT_BASE,x
  and #$00FF
  beq dw_ent_next
  lda ENT_BASE+2,x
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
  sta SPR_Y
  sep #$20
  lda ENT_BASE,x
  tay
  lda ent_spr_tbl,y
  sta TMP_W2
  lda ENT_BASE,x
  cmp #$0013
  bcc dw_ent_frame_ok
  lda TMP_W2
  clc
  adc ENT_ANIM
  sta TMP_W2
dw_ent_frame_ok:
  lda TMP_W2
  tay
  lda spr_tile_tbl,y
  sta SPR_TILE
  rep #$20
  lda #$0030            ; OAM priority 3
  sta SPR_ATTR
  lda ENT_BASE,x
  and #$00FF
  cmp #$0009
  bne dw_ent_chk_cp
  lda ENT_BASE+14,x
  and #$0003
  bne dw_ent_attr_ready
  lda #$0070            ; left-facing turret
  sta SPR_ATTR
  bra dw_ent_attr_ready
dw_ent_chk_cp:
  cmp #$000A
  bne dw_ent_attr_ready
  lda ENT_BASE+12,x
  beq dw_ent_attr_ready
  sep #$20
  lda #CHECKPOINT_LIT_TILE
  sta SPR_TILE
  rep #$20
dw_ent_attr_ready:
  jsr add_spr16
  rep #$20
dw_ent_next:
  txa
  clc
  adc #$0010
  tax
  cpx ENT_END
  beq dw_ent_done
  brl dw_ent_loop
dw_ent_done:
  ; turret projectiles (8x8 font tile 51)
  ldx #$0000
dw_proj_loop:
  lda PROJ_BASE+6,x
  beq dw_proj_next
  lda PROJ_BASE,x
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
  sta SPR_Y
  lda PROJ_BASE+4,x
  bne dw_proj_shot
  lda #$0036            ; font tile 54: falling bomb
  bra dw_proj_tile
dw_proj_shot:
  lda #$0033            ; font tile 51: turret shot
dw_proj_tile:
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
  ; hero blaster bullets (8x8 font tile 50)
  ldx #$0000
dw_hb_loop:
  lda BULLET_BASE+6,x
  beq dw_hb_next
  lda BULLET_BASE,x
  lsr a
  lsr a
  lsr a
  sec
  sbc CAM_X
  sta SPR_X
  lda BULLET_BASE+2,x
  lsr a
  lsr a
  lsr a
  sta SPR_Y
  lda #$0032
  sta SPR_TILE
  lda #$0031
  sta SPR_ATTR
  jsr add_spr8
  rep #$20
dw_hb_next:
  txa
  clc
  adc #$0008
  tax
  cpx #$0020
  bne dw_hb_loop
  ; popped coins from coin blocks (16x16 coin sprite)
  ldx #$0000
dw_pop_loop:
  lda POP_BASE+6,x
  beq dw_pop_next
  lda POP_BASE,x
  sec
  sbc CAM_X
  bmi dw_pop_next
  cmp #$0100
  bcs dw_pop_next
  sta SPR_X
  lda POP_BASE+2,x
  lsr a
  lsr a
  lsr a
  sta SPR_Y
  lda #COIN_SPR_TILE
  sta SPR_TILE
  lda #$0020            ; priority 2: slides out from behind the solid block tile
  sta SPR_ATTR
  jsr add_spr16
dw_pop_next:
  inx
  inx
  inx
  inx
  inx
  inx
  inx
  inx
  cpx #$0040
  bne dw_pop_loop
  ; blaster-armed indicator beside the hearts
  lda HERO_SHOOT
  beq dw_no_bullet_hud
  lda #$00E8
  sta SPR_X
  lda #$0008
  sta SPR_Y
  lda #$0032
  sta SPR_TILE
  lda #$0031
  sta SPR_ATTR
  jsr add_spr8
dw_no_bullet_hud:
  rep #$20
  rts

; Drift the placed Moving Cloud blocks across the sky as background sprites.
; Each cloud stays anchored to the stage, drifts slowly left with the wind and
; is only drawn while its world position is inside the camera window.
draw_clouds:
  rep #$30
  lda FRAME_W
  lsr a
  lsr a
dc_drift:
  cmp #$1500            ; wrap drift over the stage width + one screen (wraps stay off-screen)
  bcc dc_drift_ok
  sec
  sbc #$1500
  bra dc_drift
dc_drift_ok:
  sta TMP_W0
  ldx #$0000
dc_loop:
  lda CLOUD_BUF,x
  cmp #$FFFF
  beq dc_done
  sec
  sbc TMP_W0
  bcs dc_x_ready
  clc
  adc #$1500
dc_x_ready:
  cmp #$1400            ; nothing is painted past the stage's right edge
  bcs dc_next
  cmp CAM_X
  bcc dc_next
  sec
  sbc CAM_X
  cmp #$0100
  bcs dc_next
  sta SPR_X
  lda CLOUD_BUF+2,x
  sta SPR_Y
  lda #CLOUD_SPR_TILE
  sta SPR_TILE
  lda #$0020            ; priority 2: behind terrain and hero, in front of sky and hills
  sta SPR_ATTR
  jsr add_spr16
  rep #$20
dc_next:
  inx
  inx
  inx
  inx
  cpx #$0040
  bne dc_loop
dc_done:
  rts

build_oam:
  rep #$30
  jsr oam_begin
  jsr build_oam_draw
  jsr oam_trim
  rts
build_oam_draw:
  rep #$30
  lda REBUILD_PHASE
  cmp #$0002
  bne bo_no_stage_b
  jsr rebuild_stage_b
bo_no_stage_b:
  jsr update_camera
  jsr draw_clouds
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

  // Tile id -> BG map word (character index + high-priority bit on solid/hazard
  // tiles so drifting clouds stay behind the terrain).
  const tileWords = [];
  for (let i = 0; i < 64; i++) {
    const t = project.tiles[i];
    const base = metaTileTopLeft(i);
    const hi = (t && (t.solid || t.hazard)) ? 0x2000 : 0;
    tileWords.push('$' + (base | hi).toString(16).padStart(4, '0'));
  }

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
    'spike_down_tiles:', ...dataLines(asset.spikeFrames.down),
    'spike_up_tiles:', ...dataLines(asset.spikeFrames.up),
    'spr_tiles:', ...dataLines(asset.sprTiles),
    'font_tiles:', ...dataLines(asset.fontTiles),
    'stage_dma_tbl:', ...stageDmaLines,
    'spr_tile_tbl:', '  .byte ' + asset.sprTileTable.slice(0, 64).join(','),
    'ent_spr_tbl:', '  .byte $00,$01,$05,$02,$04,$03,$00,$06,$07,$08,$0D,$0F,$10,$11,$12,$13,$14,$15,$16,$17,$1A,$1D,$20,$23',
    'tile_word_tbl:', '  .word ' + tileWords.join(','),
    `msg_title: .byte ${asset.messages.title.join(',')}`,
    `msg_press: .byte ${asset.messages.press.join(',')}`,
    `msg_win: .byte ${asset.messages.win.join(',')}`,
    `msg_over: .byte ${asset.messages.over.join(',')}`,
    `msg_end: .byte ${asset.messages.end.join(',')}`,
  ].join('\n');

  return src;
}
