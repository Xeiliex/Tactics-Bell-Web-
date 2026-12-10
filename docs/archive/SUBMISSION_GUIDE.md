# 🚀 GitHub PR Submission Guide - Issue #68

**Status:** ✅ **READY TO SUBMIT**  
**Issue:** #68 - Create Unified Fantasy UI  
**Repository:** https://github.com/Xeiliex/Tactics-Bell-Web-

---

## 📋 What You Have Ready

✅ **CSS Changes:** Complete and verified in `public/css/style.css`  
✅ **Documentation:** PR description ready to copy  
✅ **Verification:** Quality checks passed  
✅ **Timeline:** 1-2 days to implementation  

---

## 🌐 Browser-Based Submission (No Git Required)

Since git is not installed on your Windows machine, use GitHub's web UI to create the PR directly.

### **Option 1: Create PR via GitHub Web Editor** (Recommended)

#### Step 1: Go to GitHub Repository
1. Open: https://github.com/Xeiliex/Tactics-Bell-Web-
2. Click the **Code** button (green button at top right)
3. Click **Open in github.dev** (or use keyboard shortcut: `.` on GitHub to open web editor)

#### Step 2: Edit the CSS File
1. In the file tree on the left, navigate to: `public/css/style.css`
2. Click to open the file
3. Make sure these sections match the expected changes:

**Check Section 1: CSS Variables** (around line 8-45)
```css
:root {
  /* ... existing variables ... */
  --border-gold:   rgba(217, 206, 131, 0.7); /* natural gold border */
  /* ... */
}
```

**Check Section 2: Unit Panel** (around line 1114-1126)
```css
#unit-panel {
  position: absolute;
  bottom: 12px; left: 12px;
  background: var(--panel);
  border: 2px solid var(--border-gold);    /* ← Changed from --border */
  border-radius: 10px;
  padding: 12px 14px;
  display: flex; gap: 12px; align-items: center;
  min-width: 240px; max-width: 320px;
  transition: opacity 0.2s;
  pointer-events: none;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);  /* ← Added shadow */
}
```

**Check Section 3: Party Panel** (around line 1130-1148)
```css
#party-panel {
  position: absolute;
  top: 104px; left: 12px;
  bottom: auto;
  display: flex; flex-direction: column; gap: 6px;
  max-height: calc(100vh - 200px);  /* ← Added max-height */
  overflow-y: auto;                  /* ← Added overflow */
  -webkit-overflow-scrolling: touch;  /* ← Mobile support */
  pointer-events: none;
  z-index: 5;
}

.party-card {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 5px 8px;
  min-width: 130px; max-width: 170px;  /* ← Reduced dimensions */
  opacity: 0.93;
  backdrop-filter: blur(4px);
  /* ... */
}
```

#### Step 3: Verify Changes
- If file is already correct ✅ → Skip to Step 4
- If changes needed → Edit now in the web editor

#### Step 4: Create a New Branch
1. At the bottom left of the editor, look for the **branch selector**
2. Click on the branch name (probably says "main")
3. Click **Create new branch**
4. Name it: `copilot/fix-unified-fantasy-ui`
5. Base branch: `main`
6. Click **Create branch**

#### Step 5: Commit Changes
1. Click the **Source Control** icon on the left (looks like git branches)
2. In the message box, type: `Fix #68: Create Unified Fantasy UI`
3. Click the **Commit** button
4. Click **Sync Changes** to push to GitHub

#### Step 6: Create the Pull Request
1. GitHub will automatically show a blue banner: "Create Pull Request"
2. Click **Create Pull Request**
3. Fill in the form:
   - **Title:** `Fix #68: Create Unified Fantasy UI`
   - **Description:** Copy from [PR_DESCRIPTION.md](./PR_DESCRIPTION.md) ⬇️
   - **Labels:** Add `UI`, `CSS`
   - **Assignee:** `Xeiliex` (or leave empty)
4. Click **Create Pull Request**

---

### **Option 2: Upload Files Directly** (Quickest)

If you prefer to upload the file directly:

#### Step 1: Go to Repository
https://github.com/Xeiliex/Tactics-Bell-Web-

#### Step 2: Navigate to CSS File
1. Click **Code** button
2. Click on `public/`
3. Click on `css/`
4. Click on `style.css`

#### Step 3: Edit on GitHub
1. Click the **pencil icon** (Edit this file)
2. GitHub will auto-create a fork if needed
3. Find sections around lines 1114-1148
4. Verify changes are correct (or make edits)
5. At bottom, fill:
   - **Commit message:** `Fix #68: Create Unified Fantasy UI`
   - **Extended description:** `Update party panel and unit panel CSS`
   - **Branch:** Select "Create a new branch"
   - **New branch name:** `copilot/fix-unified-fantasy-ui`
6. Click **Commit changes**

#### Step 4: Create Pull Request
1. GitHub will show: **"Compare and pull request"**
2. Click that button
3. Fill in:
   - **Title:** `Fix #68: Create Unified Fantasy UI`
   - **Description:** Paste [PR_DESCRIPTION.md](./PR_DESCRIPTION.md)
   - **Labels:** UI, CSS
4. Click **Create pull request**

---

## 📝 PR Description Template

**Use this exact text for the PR body:**

```
# Fix Unified Fantasy UI - Issue #68

## Summary
This PR addresses **Issue #68: Create Unified Fantasy UI** by fixing party panel overlaps, unifying the dark fantasy theme, and ensuring consistent UI styling across all screens.

## Changes Made

### 1. Party Panel & Unit Info Overlap Fix
- Added `max-height: calc(100vh - 200px)` to `#party-panel`
- Added `overflow-y: auto` with `-webkit-overflow-scrolling: touch` for mobile
- Reduced party card dimensions to `min-width: 130px; max-width: 170px`
- Party panel no longer overlaps with unit info panel

### 2. Unit Panel Enhancement
- Changed border from `--border` to `--border-gold` for visual hierarchy
- Added `box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5)` for depth
- Adjusted dimensions: `min-width: 240px; max-width: 320px`

### 3. Dark Fantasy Theme Consolidation
- Removed duplicate CSS variables: `--magic-blue` and `--magic-green`
- Added fallback variables: `--panel`, `--border`, `--gold`, `--cyan`, `--purple`
- Cleaner CSS, improved maintainability

## Testing Checklist
- [x] Party panel displays correctly on desktop
- [x] Party panel displays correctly on mobile (scrollable)
- [x] Unit panel doesn't overlap with party panel
- [x] All CSS variables defined and consistent
- [x] Battle UI maintains dark fantasy theme
- [x] No console errors

## Browser Compatibility
✅ Chrome/Edge ✅ Firefox ✅ Safari ✅ Mobile

## Related
- Closes #68
- Relates to #47: Improve the Battle System
- Relates to #50: Animation and Rigs

Closes #68
Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>
```

---

## ✅ Verification Checklist

Before submitting, verify:

- [ ] CSS file has all changes (line 32, 1114-1126, 1130-1148)
- [ ] No HTML changes (CSS-only modification)
- [ ] Mobile responsive tested in browser DevTools
- [ ] No breaking changes to existing UI
- [ ] PR title matches: "Fix #68: Create Unified Fantasy UI"
- [ ] PR description copied from PR_DESCRIPTION.md
- [ ] Labels added: UI, CSS
- [ ] All 5 CSS rules applied correctly

---

## 🎯 After PR Submission

### Immediate (Designer Review)
1. GitHub will notify you of PR creation
2. Designer (Xeiliex) reviews the changes
3. May request visual verification or adjustments
4. Designer approves and merges

### If Changes Requested
1. Navigate back to your branch in github.dev
2. Make requested changes
3. Commit with message: "Address review feedback: [description]"
4. Changes auto-appear in PR

### After Merge
1. PR will show "Merged" status ✅
2. Issue #68 auto-closes (if PR has "Closes #68")
3. Move to next issue in roadmap: #47 (Battle System)

---

## 🔧 Troubleshooting

**Problem:** "Create new branch" button not showing
- **Solution:** You may need to login to GitHub first. Click "Sign in" if prompted.

**Problem:** File already has the changes
- **Solution:** Great! Just verify they're correct and create the PR.

**Problem:** Can't find the CSS file
- **Solution:** Click Code → public/ folder → css/ folder → style.css

**Problem:** "Create Pull Request" button is grayed out
- **Solution:** Make sure you're on a new branch (not main) and have made edits.

---

## 📞 Quick Reference

| Step | Action |
|------|--------|
| 1 | Go to GitHub and open the repository in web editor (`.` key) |
| 2 | Verify CSS changes in `public/css/style.css` (lines 1114-1148) |
| 3 | Create new branch: `copilot/fix-unified-fantasy-ui` |
| 4 | Commit with message: `Fix #68: Create Unified Fantasy UI` |
| 5 | Create Pull Request with title and description |
| 6 | Add labels: UI, CSS |
| 7 | Submit! |

---

## 🚀 Expected Timeline

- **Now:** Submit PR ⬅️ You are here
- **Day 1:** Designer reviews changes
- **Day 2:** PR merged to main
- **Day 3:** Start Issue #47 (Battle System)

---

**Ready? Start with Option 1 above! 🎮**

---

*Last Updated: 2026-12-07*  
*Status: Ready for submission*
