# Issue #68: Create Unified Fantasy UI - Implementation Plan

## Problem Analysis

### Current Issues
1. **Party UI Overlap with Character Info Panel**
   - `#party-panel` positioned at `top: 104px; left: 12px;`
   - `#unit-panel` positioned at `bottom: 12px; left: 12px;`
   - Both panels are display-only but have narrow max-width constraints (150-190px)
   - When party has many members or unit info is detailed, panels can visually conflict

2. **Inconsistent Menu Layout**
   - Main menu has too many options stacked vertically
   - No clear visual hierarchy or grouping
   - Menu items vary in size and spacing

3. **Dark Fantasy Theme - Theme Consistency Issues**
   - Color palette uses earthy, gold, and brown tones (good)
   - Some CSS variables are duplicated or unused
   - Inconsistent border colors and glows across panels
   - Missing unified hover/focus states

## Solution Strategy

### Phase 1: Fix Party Panel & Unit Info Overlap (Priority)
- **Adjust Party Panel Layout**
  - Change from vertical column layout to compact horizontal rows
  - Reduce font sizes and padding slightly for party cards
  - Add scroll-safe max-height to party panel
  - Ensure party panel doesn't exceed viewport bounds

- **Improve Unit Panel Clarity**
  - Keep at bottom-left but add clear visual separation
  - Increase contrast with background
  - Ensure HP bar is easily readable

### Phase 2: Unify Fantasy Theme (Follow Existing Design)
- **Consolidate CSS Variables**
  - Eliminate duplicate color definitions
  - Create consistent naming convention
  - Apply unified border and glow effects

- **Menu Consistency**
  - Ensure all menu buttons follow the same styling
  - Consistent padding and hover states
  - Clear visual focus indicators

### Phase 3: Test & Verify
- Verify no overlapping occurs at different screen sizes
- Test all menu interactions
- Confirm dark fantasy theme is visually consistent

## Changes to Make

### File: `public/css/style.css`

#### Fix #1: Party Panel Responsive Layout
```css
#party-panel {
  position: absolute;
  top: 104px;
  left: 12px;
  right: auto;
  bottom: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: calc(100vh - 200px); /* Leave room for unit panel */
  overflow-y: auto;
  pointer-events: none;
  z-index: 5;
  /* Smooth scrolling for touch devices */
  -webkit-overflow-scrolling: touch;
}
```

#### Fix #2: Party Card Sizing
```css
.party-card {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 5px 8px;
  min-width: 140px;
  max-width: 180px;
  opacity: 0.93;
  backdrop-filter: blur(4px);
  flex-shrink: 0;
}

.party-card-name {
  font-family: var(--font-title);
  font-size: 12px;
  color: #e8dcc8;
  letter-spacing: 0.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
```

#### Fix #3: Unit Panel Enhancement
```css
#unit-panel {
  position: absolute;
  bottom: 12px;
  left: 12px;
  background: var(--panel);
  border: 2px solid var(--border-gold);
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  gap: 12px;
  align-items: center;
  min-width: 240px;
  max-width: 320px;
  transition: opacity 0.2s;
  pointer-events: none;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
}
```

#### Fix #4: Unify Color Palette (Clean Up CSS Variables)
- Remove duplicate definitions of `--magic-purple`, `--magic-blue`, `--magic-green`
- Consolidate to single definitions
- Ensure consistent usage across all panels

#### Fix #5: Menu Button Consistency
```css
.action-btn,
.party-select-grid button,
.fantasy-menu button {
  background: var(--panel);
  border: 2px solid var(--border-gold);
  border-radius: 8px;
  color: var(--parchment);
  padding: 10px 16px;
  font-family: var(--font-medieval);
  font-size: 0.95em;
  cursor: pointer;
  transition: all 0.2s ease;
}

.action-btn:hover,
.party-select-grid button:hover,
.fantasy-menu button:hover {
  border-color: var(--bell-gold);
  box-shadow: 0 0 12px rgba(217, 206, 131, 0.3);
  transform: translateY(-2px);
}
```

## Testing Checklist
- [ ] Party panel displays correctly on mobile (vertical stack)
- [ ] Party panel displays correctly on desktop (compact rows)
- [ ] Unit panel doesn't overlap with party panel
- [ ] All buttons follow consistent hover/focus styling
- [ ] Dark fantasy theme colors are consistent across UI
- [ ] No visual glitches or misalignments
- [ ] Accessibility maintained (focus states, contrast)

## Notes
- Keep existing dark fantasy color palette (earthy golds and browns)
- Maintain pointer-events: none on party panel (display-only)
- Preserve animation system (anime.js integration)
- Ensure mobile responsiveness
