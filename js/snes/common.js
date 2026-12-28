// Shared 65816 runtime: PPU setup, DMA helpers, input, OAM builders, HUD and score.

import { HEART_GLYPH } from '../font.js';
import { dataLines } from './encode.js';

export const COMMON_DEFS = `
; ---- Direct page variables (word aligned) ----
.equ JOY_W      $00
.equ PREV_W     $02
.equ NEW_W      $04
.equ TMP_W0     $06
.equ TMP_W1     $08
.equ TMP_W2     $0A
.equ TMP_W3     $0C
.equ OAM_IDX    $0E
.equ SPR_X      $10
.equ SPR_Y      $12
.equ SPR_TILE   $14
.equ SPR_ATTR   $16
.equ TXT_PTR    $18
.equ TXT_X      $1A
.equ TXT_Y      $1C
.equ DMA_MODE   $1E
.equ DMA_DST    $20
.equ DMA_SRC    $22
.equ DMA_LEN    $26
.equ DMA_VRAM   $28
.equ CGRAM_ADDR $2A
.equ SCROLL_X   $2C
.equ SCROLL_Y   $2E
.equ SCORE_B    $30
.equ TMP_ADD    $34
.equ GAME_STATE $36
.equ FRAME_W    $38
.equ HEALTH     $3A
.equ HUD_TMR    $3C
.equ TMP_COL    $40
.equ TMP_ROW    $42
.equ TMP_PX     $44
.equ TMP_PY     $46
.equ TMP_TILE   $48
.equ TMP_FLAG   $4A
.equ TMP_W4     $4C
.equ PAD_WARM   $4E
.equ STAGE_NUM  $6E
.equ BRIGHT     $70
.equ SFX_TOGGLE $72
.equ APU_TICK   $74
.equ MUSIC_TOGGLE $76
.equ OAM_PREV   $B4

; ---- WRAM buffers ----
.equ OAM_BUF    $0200
.equ OAM_HI     $0400
.equ ENT_BASE   $0500
.equ PB_BASE    $0700
.equ EB_BASE    $0740
.equ STAGE_WORK $0900
.equ NMI_ACTIVE $01F0  ; nonzero while the NMI handler is running

; ---- Controller bits ----
.equ PAD_B      $8000
.equ PAD_Y      $4000
.equ PAD_SELECT $2000
.equ PAD_START  $1000
.equ PAD_UP     $0800
.equ PAD_DOWN   $0400
.equ PAD_LEFT   $0200
.equ PAD_RIGHT  $0100
.equ PAD_A      $0080
.equ PAD_X      $0040
.equ PAD_L      $0020
.equ PAD_R      $0010
.equ PAD_JUMP   $8080
.equ PAD_FIRE   $0080

; ---- Game states ----
.equ STATE_PLAY   0
.equ STATE_WIN    1
.equ STATE_OVER   2
.equ STATE_TITLE  3
.equ STATE_END    4
.equ STATE_DEAD   5

; ---- Sound effect ids (APU command bytes) ----
.equ SFX_JUMP   1
.equ SFX_STOMP  2
.equ SFX_COIN   3
.equ SFX_SHOT   4
.equ SFX_HIT    5
.equ SFX_CLEAR  6
.equ SFX_DEATH  7

; ---- Music commands (APU port 3, $2143) ----
.equ MUSIC_CMD_START 1
.equ MUSIC_CMD_FADE  2
`;

export function uploadVramSeq(label, vramWord, byteLen) {
  return [
    '  rep #$20',
    `  lda #${label}`,
    '  sta DMA_SRC',
    `  lda #$${byteLen.toString(16).padStart(4, '0')}`,
    '  sta DMA_LEN',
    `  lda #$${vramWord.toString(16).padStart(4, '0')}`,
    '  sta DMA_VRAM',
    '  jsr upload_vram',
    '  rep #$20',
  ].join('\n');
}

export function uploadCgramSeq(label, byteLen, cgAddr) {
  return [
    '  rep #$20',
    `  lda #${label}`,
    '  sta DMA_SRC',
    `  lda #$${byteLen.toString(16).padStart(4, '0')}`,
    '  sta DMA_LEN',
    '  sep #$20',
    `  lda #$${cgAddr.toString(16).padStart(2, '0')}`,
    '  sta CGRAM_ADDR',
    '  rep #$20',
    '  jsr upload_cgram',
    '  rep #$20',
  ].join('\n');
}

export const COMMON_INIT = `
; ---- CPU / PPU bring-up ----
reset:
  sei
  clc
  xce
  rep #$10
  ldx #$1FFF
  txs
  sep #$20
  lda #$00
  pha
  plb
  lda #$80
  sta $2100
  lda #$00
  sta $4200
  sta $420C
  sta $420D
  rep #$30
  lda #$0000
  sta NMI_ACTIVE
  tcd
  sep #$20
  lda #$11
  sta $2105            ; Mode 1, BG1 16x16 characters
  lda #$02
  sta $2101            ; OBJ: 8x8/16x16, name base $4000
  lda #$00
  sta $2106
  sta $2123
  sta $2124
  sta $2125
  sta $212D
  sta $212E
  sta $212F
  sta $2130
  sta $2131
  sta $2133
  sta $210B            ; BG1 CHR at VRAM $0000
  lda #BG1SC_VALUE
  sta $2107
  lda #$11
  sta $212C            ; main screen: BG1 + OBJ
  lda #$00
  sta DMA_SRC+2
  rep #$20
`;

export function buildInitTail() {
  return `
  jsr game_init
  rep #$30
init_wait_vb:
  sep #$20
  lda $4212
  and #$80
  beq init_wait_vb
  lda #$80
  sta $4200            ; enable NMI
  rep #$30
main_loop:
  wai
  bra main_loop
`;
}

export const COMMON_ROUTINES = `
; ---------------------------------------------------------------------------
; DMA helpers
; ---------------------------------------------------------------------------
do_dma:
  sep #$20
  lda DMA_MODE
  sta $4300
  lda DMA_DST
  sta $4301
  lda DMA_SRC
  sta $4302
  lda DMA_SRC+1
  sta $4303
  lda DMA_SRC+2
  sta $4304
  lda DMA_LEN
  sta $4305
  lda DMA_LEN+1
  sta $4306
  lda #$01
  sta $420B
  rep #$20
  rts

upload_vram:
  sep #$20
  lda #$80
  sta $2115
  lda DMA_VRAM
  sta $2116
  lda DMA_VRAM+1
  sta $2117
  lda #$18
  sta DMA_DST
  lda #$01
  sta DMA_MODE
  jsr do_dma
  rts

upload_cgram:
  sep #$20
  lda CGRAM_ADDR
  sta $2121
  lda #$22
  sta DMA_DST
  lda #$00
  sta DMA_MODE
  jsr do_dma
  rts

; Force-blank the screen while stage data is copied into VRAM/WRAM.
begin_blank:
  sep #$20
  lda #$80
  sta $2100
  sta BRIGHT
  rep #$20
  rts

; Release the forced blank; the next NMI turns the display back on.
end_blank:
  sep #$20
  lda #$0F
  sta BRIGHT
  rep #$20
  rts

; copy_to_wram: copies DMA_LEN bytes from DMA_SRC (24-bit ROM) to WRAM at TMP_W0.
copy_to_wram:
  sep #$20
  lda TMP_W0
  sta $2181
  lda TMP_W0+1
  sta $2182
  lda #$00
  sta $2183
  lda #$00
  sta DMA_MODE
  lda #$80
  sta DMA_DST
  jsr do_dma
  rts

; ---------------------------------------------------------------------------
; NMI: upload OAM + scroll, turn the screen on. Game logic runs after this.
; ---------------------------------------------------------------------------
irq:
  rti

nmi:
  rep #$30
  pha                  ; preserve A: a second NMI may arrive while this handler runs
  sep #$20
  lda #$00
  pha
  plb
  lda $4210            ; acknowledge NMI
  lda NMI_ACTIVE
  bne nmi_nested
  lda #$01
  sta NMI_ACTIVE
  jsr nmi_upload
  jsr read_pad
  rep #$20
  jsr sfx_tick
  jsr game_update
  jsr build_oam
  sep #$20
  lda #$00
  sta NMI_ACTIVE
nmi_nested:
  rep #$30
  pla
  rti

nmi_upload:
  sep #$20
  ; OAM low table (512 bytes)
  lda #$00
  sta $2102
  sta $2103
  lda #$00
  sta $4300
  lda #$04
  sta $4301
  lda #$00
  sta $4302
  lda #$02
  sta $4303
  sta $4304
  lda #$00
  sta $4305
  lda #$02
  sta $4306
  lda #$01
  sta $420B
  ; OAM high table (32 bytes)
  lda #$00
  sta $2102
  lda #$01
  sta $2103
  lda #$00
  sta $4302
  lda #$04
  sta $4303
  lda #$20
  sta $4305
  lda #$00
  sta $4306
  lda #$01
  sta $420B
  ; Engine hook: stream map columns into VRAM while the vblank window is open.
  rep #$20
  jsr vblank_stream
  sep #$20
  ; BG1 scroll (low byte first, then high byte)
  lda SCROLL_X
  sta $210D
  lda SCROLL_X+1
  sta $210D
  lda SCROLL_Y
  sta $210E
  lda SCROLL_Y+1
  sta $210E
  lda BRIGHT
  sta $2100
  rts

; ---------------------------------------------------------------------------
; Controller reading: builds JOY_W in SNES auto-read bit layout.
; ---------------------------------------------------------------------------
read_pad:
  rep #$30
  lda #$0000
  sta JOY_W
  sep #$20
  lda #$01
  sta $4016
  lda #$00
  sta $4016
  ldx #$0010
read_pad_loop:
  lda $4016
  lsr a
  rol JOY_W
  rol JOY_W+1
  dex
  bne read_pad_loop
  rep #$30
  lda PAD_WARM
  bne read_pad_edges
  ; First read after boot only establishes the baseline state.
  lda #$0001
  sta PAD_WARM
  lda JOY_W
  sta PREV_W
  lda #$0000
  sta NEW_W
  rts
read_pad_edges:
  lda PREV_W
  eor #$FFFF
  and JOY_W
  sta NEW_W
  lda JOY_W
  sta PREV_W
  rts

; ---------------------------------------------------------------------------
; Shadow OAM construction helpers
; ---------------------------------------------------------------------------
; oam_begin: reset the shadow OAM write cursor and clear the high-bit table.
oam_begin:
  rep #$30
  lda #$0000
  sta OAM_IDX
  ldx #$0000
  lda #$0000
oam_begin_hi:
  sta OAM_HI,x
  inx
  inx
  cpx #$0020
  bne oam_begin_hi
  rts

; oam_trim: hide unused entries left over from the previous frame. Only the
; range between this frame's sprite count and the previous frame's count is
; cleared, instead of rewriting all 128 shadow entries every frame.
oam_trim:
  rep #$30
  lda OAM_IDX
  cmp OAM_PREV
  bcs oam_trim_store
  asl a
  asl a
  tax
  lda OAM_PREV
  sec
  sbc OAM_IDX
  sta TMP_W0
  lda #$F000
oam_trim_loop:
  sta OAM_BUF,x
  lda #$0000
  sta OAM_BUF+2,x
  lda #$F000
  inx
  inx
  inx
  inx
  dec TMP_W0
  bne oam_trim_loop
oam_trim_store:
  lda OAM_IDX
  sta OAM_PREV
  rts

; add_spr8: places an 8x8 sprite. Inputs SPR_X, SPR_Y, SPR_TILE, SPR_ATTR.
; Advances SPR_X by 8. Preserves X and Y, returns with A16/X16.
add_spr8:
  rep #$30
  phx
  lda SPR_Y
  cmp #$00F0
  bcs add_spr8_done
  lda SPR_X
  cmp #$0100
  bcs add_spr8_done
  lda OAM_IDX
  cmp #$0080
  bcs add_spr8_done
  asl a
  asl a
  tax
  sep #$20
  lda SPR_X
  sta OAM_BUF,x
  lda SPR_Y
  sta OAM_BUF+1,x
  lda SPR_TILE
  sta OAM_BUF+2,x
  lda SPR_ATTR
  sta OAM_BUF+3,x
  rep #$20
  inc OAM_IDX
  lda SPR_X
  clc
  adc #$0008
  sta SPR_X
add_spr8_done:
  plx
  rts

; add_spr16: places a 16x16 sprite (sets the OAM size bit).
; Inputs SPR_X, SPR_Y, SPR_TILE (top-left tile index), SPR_ATTR.
; Advances SPR_X by 8. Preserves X and Y, returns with A16/X16.
add_spr16:
  rep #$30
  phx
  phy
  lda SPR_Y
  cmp #$00F0
  bcs add_spr16_done
  lda SPR_X
  cmp #$0100
  bcs add_spr16_done
  lda OAM_IDX
  cmp #$0080
  bcs add_spr16_done
  pha
  asl a
  asl a
  tax
  sep #$20
  lda SPR_X
  sta OAM_BUF,x
  lda SPR_Y
  sta OAM_BUF+1,x
  lda SPR_TILE
  sta OAM_BUF+2,x
  lda SPR_ATTR
  sta OAM_BUF+3,x
  rep #$20
  pla
  pha
  lsr a
  lsr a
  tax
  pla
  and #$0003
  asl a
  inc a
  tay
  sep #$20
  lda bitmask_tbl,y
  ora OAM_HI,x
  sta OAM_HI,x
  rep #$20
  inc OAM_IDX
  lda SPR_X
  clc
  adc #$0008
  sta SPR_X
add_spr16_done:
  ply
  plx
  rts

; draw_text: draws a 0xFF-terminated tile-index string at TXT_X/TXT_Y.
draw_text:
  rep #$30
  lda #$0031            ; priority 3 (front of BG), palette 0, font page bit
  sta SPR_ATTR
  lda TXT_X
  sta SPR_X
  lda TXT_Y
  sta SPR_Y
  ldy #$0000
draw_text_loop:
  sep #$20
  lda (TXT_PTR),y
  cmp #$FF
  beq draw_text_done
  sta SPR_TILE
  rep #$20
  jsr add_spr8
  rep #$20
  iny
  bra draw_text_loop
draw_text_done:
  rep #$20
  rts

; ---------------------------------------------------------------------------
; Score (6 BCD digits stored high-to-low at SCORE_B)
; ---------------------------------------------------------------------------
add_score:
  rep #$20
  sta TMP_ADD
  sep #$20
  sed
  clc
  lda SCORE_B+2
  adc TMP_ADD
  sta SCORE_B+2
  lda SCORE_B+1
  adc TMP_ADD+1
  sta SCORE_B+1
  lda SCORE_B
  adc #$00
  sta SCORE_B
  cld
  rep #$20
  rts

draw_hud:
  rep #$30
  lda #$0008
  sta SPR_Y
  lda #$0031            ; priority 3, font page bit
  sta SPR_ATTR
  lda #$0008
  sta SPR_X
  ldy #$0000
hud_score_loop:
  lda SCORE_B,y
  and #$00FF
  sta TMP_W0
  lsr a
  lsr a
  lsr a
  lsr a
  sta SPR_TILE
  jsr add_spr8
  rep #$20
  lda TMP_W0
  and #$000F
  sta SPR_TILE
  jsr add_spr8
  rep #$20
  iny
  cpy #$0003
  bne hud_score_loop
  lda HEALTH
  and #$000F
  sta TMP_W0
  lda #$00D8
  sta SPR_X
  lda #$0008
  sta SPR_Y
  lda #$${HEART_GLYPH.toString(16).padStart(2, '0')}
  sta SPR_TILE
  lda #$0031            ; priority 3, font page bit
  sta SPR_ATTR
  jsr add_spr8
  rep #$20
  lda TMP_W0
  cmp #$0009
  bcc hud_life_ok
  lda #$0009
hud_life_ok:
  sta SPR_TILE
  jsr add_spr8
  rep #$20
  rts
`;

export const COMMON_DATA = `
bitmask_tbl:
  .byte $01,$02,$04,$08,$10,$20,$40,$80
anim3_tbl:
  .byte $00,$01,$02,$01
`;

// ---------------------------------------------------------------------------
// Sound effects and music: 65816 side of the SPC700 driver.
// When both are disabled on export, the entry points collapse to RTS stubs and
// no APU data is included in the ROM.
// ---------------------------------------------------------------------------
export function buildSfxRoutines(sfxEnabled, musicEnabled, blobLength) {
  if (!sfxEnabled && !musicEnabled) {
    return `
; ---- Audio disabled ----
sfx_init:
sfx_play:
sfx_tick:
music_play:
music_fade:
  rts
`;
  }
  const sfxPlay = sfxEnabled ? `
; A16 = effect id (1..7). Toggles bit 7 so repeats are always seen as new.
; Audio ports live in bank 0, so switch DB for the write and restore it after.
sfx_play:
  phb
  sep #$20
  sta TMP_W0
  lda #$00
  pha
  plb
  lda SFX_TOGGLE
  eor #$80
  sta SFX_TOGGLE
  ora TMP_W0
  sta $2140
  plb
  rep #$20
  rts
` : `
sfx_play:
  rts
`;
  const musicControl = musicEnabled ? `
; Starts the looping chiptune track from the top (port 3).
music_play:
  phb
  sep #$20
  lda #$00
  pha
  plb
  lda MUSIC_TOGGLE
  eor #$80
  sta MUSIC_TOGGLE
  ora #MUSIC_CMD_START
  sta $2143
  plb
  rep #$20
  rts

; Fades the music out over about half a second.
music_fade:
  phb
  sep #$20
  lda #$00
  pha
  plb
  lda MUSIC_TOGGLE
  eor #$80
  sta MUSIC_TOGGLE
  ora #MUSIC_CMD_FADE
  sta $2143
  plb
  rep #$20
  rts
` : `
music_play:
music_fade:
  rts
`;
  return `
; ---- SPC700 audio upload, trigger and frame tick ----
sfx_init:
  rep #$30
  sep #$20
  lda #$00
  sta SFX_TOGGLE
  sta MUSIC_TOGGLE
  sta APU_TICK
  rep #$20
sfx_wait_bbaa:
  lda $2140
  cmp #$BBAA
  bne sfx_wait_bbaa
  sep #$20
  lda #$00
  sta $2142
  lda #$02
  sta $2143
  lda #$01
  sta $2141
  lda #$CC
  sta $2140
sfx_wait_cc:
  cmp $2140
  bne sfx_wait_cc
  ldx #$0000
  ldy #$0000
sfx_send_loop:
  lda spc_blob,x
  sta $2141
  tya
  sta $2140
sfx_wait_ack:
  cmp $2140
  bne sfx_wait_ack
  inx
  iny
  cpx #${blobLength}
  bne sfx_send_loop
  lda #$00
  sta $2142
  lda #$02
  sta $2143
  lda #$00
  sta $2141
  tya
  clc
  adc #$02
  bne sfx_start_send
  inc a
sfx_start_send:
  sta $2140
sfx_wait_start:
  cmp $2140
  bne sfx_wait_start
  sep #$20
  ldy #$2000
sfx_wait_drv:
  lda $2141
  cmp #$A5
  beq sfx_drv_ok
  dey
  bne sfx_wait_drv
sfx_drv_ok:
  rep #$30
  rts
${sfxPlay}${musicControl}
; Called every frame from NMI: advances the SPC700 effect and music sequencers.
sfx_tick:
  sep #$20
  inc APU_TICK
  lda APU_TICK
  sta $2142
  rep #$20
  rts
`;
}

export function buildSfxData(blob) {
  if (!blob) return '';
  return ['spc_blob:', ...dataLines(blob, 24)].join('\n');
}
