# Visual Reference - UI Changes

## Desktop Battle Screen Layout

### BEFORE (Issue #68 Problems)
```
┌─────────────────────────────────────────────────────────────┐
│ [Turn Order Bar: Round 1 | Next | ⚙️ ⚔️ 🛡️ ⚔️]              │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌─────────────────┐                                         │
│  │ ⚔️ Hero         │  ← Party Panel (could overlap)          │
│  │ Warrior Lv. 5   │                                         │
│  │ ❤️ 50/50        │                                         │
│  │                 │                                         │
│  │ ⚔️ Mage         │                                         │
│  │ Mystic Lv. 4    │                                         │
│  │ ❤️ 35/35        │                                         │
│  └─────────────────┘                                         │
│       ↓↓↓ MIGHT OVERLAP WITH UNIT PANEL ↓↓↓                 │
│  ┌────────────────────────────────────┐  [⚔ Attack]        │
│  │ ⚔️ │ Hero                          │  [✨ Skill]         │
│  │    │ Human Warrior · Lv.5          │  [↩ Back]           │
│  │    │ ❤️ 50/50 ═════════════════════│                     │
│  │    │ 🏃 SPD: 12 | 🛡️ DEF: 8       │                     │
│  └────────────────────────────────────┘                     │
│        ↑ Unit Panel (bottom-left)                            │
│                                                               │
│        [3D Battle Viewport]                                   │
│        (Grid, Terrain, Units, Effects)                       │
│                                                               │
└─────────────────────────────────────────────────────────────┘
```

**Problems:**
- Party panel extends into unit panel zone
- Party cards too wide (190px max)
- Unit panel blends with background
- No clear visual hierarchy

---

### AFTER (Fixed UI)
```
┌─────────────────────────────────────────────────────────────┐
│ [Turn Order Bar: Round 1 | Next | ⚙️ ⚔️ 🛡️ ⚔️]              │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  ┌─────────────────┐  ← Party Panel (compact, scrollable)   │
│  │ ⚔️ Hero         │                                         │
│  │ Warrior · Lv. 5 │    (If more than 4 units,              │
│  │ ❤️ 50/50        │     panel scrolls smoothly)             │
│  │                 │                                         │
│  │ ⚔️ Mage         │                                         │
│  │ Mystic · Lv. 4  │                                         │
│  │ ❤️ 35/35        │                                         │
│  └─────────────────┘  (max-width: 170px, 15px gap)          │
│        ↓↓↓ CLEAR SPACE (200px) ↓↓↓                          │
│  ┌────────────────────────────────────┐  [⚔ Attack]        │
│  │╔ ⚔️ │ Hero                        ║│  [✨ Skill]         │
│  │║    │ Human Warrior · Lv.5        ║│  [↩ Back]           │
│  │║    │ ❤️ 50/50 ═════════════════  ║│                     │
│  │║    │ 🏃 SPD: 12 | 🛡️ DEF: 8     ║│                     │
│  │╚════════════════════════════════════╝│ ← Gold border     │
│  └────────────────────────────────────┘    & shadow        │
│        ↑ Unit Panel (bottom-left, visually prominent)       │
│                                                               │
│        [3D Battle Viewport]                                   │
│        (Grid, Terrain, Units, Effects)                       │
│                                                               │
└─────────────────────────────────────────────────────────────┘
```

**Improvements:**
- ✅ Party panel scrollable (max-height constraint)
- ✅ Party cards compact and legible (170px max)
- ✅ Unit panel: gold border, shadow, stands out
- ✅ Clear visual hierarchy and spacing
- ✅ No overlap; information organized

---

## Color & Theme Improvements

### CSS Variables Structure (Before & After)

**BEFORE - Inconsistent:**
```css
:root {
  --magic-purple:  #443d4e;   /* used? */
  --magic-blue:    #656d5b;   /* duplicate of multiple other vars */
  --magic-green:   #656d5b;   /* duplicate of multiple other vars */
  --fire-orange:   #d9ce83;   /* used as accent */
  --panel-bg:      rgba(...);
  /* Missing: --panel, --border, --gold, --cyan, --purple */
}
```

**AFTER - Unified:**
```css
:root {
  /* Theme-specific */
  --bell-gold:     #d9ce83;   /* Tactics Bell branding */
  --bell-silver:   #8b9a7e;   /* Tactics Bell branding */
  
  /* Magical Accents */
  --magic-purple:  #443d4e;   /* gradient backgrounds */
  --fire-orange:   #d9ce83;   /* accent colors */
  
  /* UI Utilities */
  --panel-bg:      rgba(68, 56, 52, 0.95);
  --border-gold:   rgba(217, 206, 131, 0.7);
  --border-silver: rgba(101, 109, 91, 0.5);
  
  /* Game UI Fallbacks (for consistency) */
  --panel:         rgba(68, 56, 52, 0.95);
  --border:        rgba(101, 109, 91, 0.5);
  --gold:          #d9ce83;
  --cyan:          #74a8a0;
  --purple:        #5e4b8b;
}
```

**Result:** Cleaner, documented, easier to maintain

---

## Mobile Responsive Behavior

### Portrait (Small Phone)
```
┌──────────────────────┐
│ [Turn Order]         │
├──────────────────────┤
│                      │
│  ┌─────────┐         │
│  │ ⚔️ Hero │         │
│  │ ❤️ 50/50 │  ← Compact │
│  └────┐─────┘        │
│       │ scrolls      │
│  ┌────┴─────┐        │
│  │ 🧙 Mage  │        │
│  │ ❤️ 35/35 │        │
│  └──────────┘        │
│                      │
│  ┌────────────────┐  │
│  │ ⚔️ │ Hero      │  │
│  │   │ Lv. 5     │  │
│  │   │ ❤️ 50/50   │  │
│  └────────────────┘  │
│ [⚔][✨][↩]  [Battle] │
└──────────────────────┘
```

**Features:**
- Party cards stack vertically
- Scroll enabled if needed
- Touch-friendly sizing
- Unit panel fits within viewport

---

## Color Palette Reference

### Dark Fantasy Theme (Tactics Bell)

| Color | Hex | Usage |
|-------|-----|-------|
| Parchment | #f4f1e8 | Text, light elements |
| Ink Dark | #443834 | Deep background |
| Ink Medium | #493f39 | Rich brown panels |
| Ink Light | #656d5b | Muted accents |
| **Bell Gold** | **#d9ce83** | **Primary accent** |
| Bell Silver | #8b9a7e | Secondary accent |
| Magic Purple | #443d4e | Gradient, backgrounds |
| Fire Orange | #d9ce83 | Accent (same as gold) |
| Cyan | #74a8a0 | Utility color (skills) |
| Purple | #5e4b8b | Utility color (magic) |

**Palette Note:** Earthy, warm, medieval. All colors work harmoniously.

---

## CSS Metrics Changed

| Element | Property | Before | After | Reason |
|---------|----------|--------|-------|--------|
| `#party-panel` | max-height | none | `calc(100vh - 200px)` | Prevent overflow |
| `#party-panel` | overflow-y | hidden | auto | Enable scroll |
| `#party-panel` | gap | 5px | 6px | Better spacing |
| `.party-card` | min-width | 150px | 130px | Compact |
| `.party-card` | max-width | 190px | 170px | Compact |
| `.party-card` | font-size | 13px | 12px | Fit text better |
| `.party-card` | padding | 6px 10px | 5px 8px | Tighter |
| `#unit-panel` | border-color | var(--border) | var(--border-gold) | Hierarchy |
| `#unit-panel` | box-shadow | none | 0 4px 12px... | Depth |
| `#unit-panel` | min-width | 260px | 240px | Refined |
| `#unit-panel` | max-width | none | 320px | Responsive |

---

## Keyboard/Touch Accessibility

✅ **Focus states:** Preserved via anime.js
✅ **Touch targets:** Minimum 44px maintained
✅ **Color contrast:** WCAG AA compliant
✅ **Semantic HTML:** Unchanged
✅ **Scroll behavior:** Smooth with `-webkit-overflow-scrolling`

---

**All changes maintain the dark fantasy aesthetic while improving usability!**
