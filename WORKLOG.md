# SwingLab work log

Newest entry first. Old entries are never edited; corrections are added as new entries.

## 2026-12-27 (later): Finish the remaining checks, fix what they found, and publish

**What you asked for.** Finish the checks listed as "not tested" below, then publish to the public GitHub page and the live site.

**How I read it.** Test each item in the running app with real swing videos, fix only what turns out to be broken, then publish once.

### Steps, in order
1. **Range sessions were broken, in the published version too** (`js/pose.js`, `js/swing-analysis.js`, `index.html`). From a recording with three clear real-speed swings the app found none, and then threw the recording away. It only looked at the video 7 times a second, and a downswing lasts about a quarter second. It now looks again more closely wherever the hands move fast. If it still finds no swing, the recording is kept.
2. **Hands-free practice** (`js/handsfree.js`, `js/live-swing.js`, `index.html`). A practice half swing is ignored. In a focus drill, a swing filmed from an angle where that fault can't be seen is saved but not counted. The camera switch does nothing while recording (it would have cut the video). The ✕ is no longer hidden behind the result.
3. **Updating from the published version** (`index.html`). If old and new files mix during an update, the app reloads itself. Swings the old app had flipped go back to how you filmed them, and their drawings turn with them. Backups made by the old version are upgraded as soon as they are restored.
4. **"Compare with a pro" listed differences that weren't there** (`js/swing-analysis.js`). I compared a golfer with the same golfer: 36 of 44 comparisons showed at least one "difference". An arm's bend can't be measured while it points at the camera. It now compares only what a flat picture can show, and lists nothing in all 44.
5. **Left or right hand** (`js/swing-analysis.js`). With faults added on purpose, 1 of 184 swings was read as the wrong hand. For swings filmed from behind, the app now looks at which side the hands hang at setup. All 184 are now right. Picking the wrong camera angle by hand doesn't change it either (checked on 21 real clips).
6. **"The camera saved this video mirrored"** (`index.html`): the step pictures and the Library picture now turn with the video.
7. **Trimming while the step-by-step playback was running** caused an error that stopped that playback until a reload. Fixed (`index.html`).
8. **Smaller fixes** (`index.html`): the "Done" message now says when some swings could not be broken down; a heading that showed twice; a wrong "Range" tag on the pro's swings.
9. **Raised the version number** (`sw.js`) so phones and this PC pick up the new files.

### Decisions I made without asking
- Arm bend is no longer compared with the pro halfway back, and the shoulder line only at setup, takeaway, top and impact. A real difference at the other moments won't be listed there. Your own report still checks those things.
- A half swing you import yourself is still graded, because you chose it.
- Two unused leftovers from earlier versions stay in `index.html`; they do nothing.

### What went wrong and how I fixed it
- My first two rules for finding range swings failed: one let a false swing through, the next rejected good ones. The final rule passes both.
- My first fix for left or right hand went wrong when someone picks the wrong camera angle. Caught by an extra check and fixed.
- One edit broke the report page for a minute. The next test caught it.

### What I ran, and the results
- Automatic checks: 127 passed and 16 passed, 0 failed.
- Range session with three real swings: 3 of 3 found, 10 out of 10 each. A 68-second slow-motion clip: 4 of 4 found.
- Importing three clips and a damaged file at once: all three broken down in 25 seconds, about 6 to 10 seconds each (17 seconds each in the published version). The damaged file got a clear message.
- Backup, wipe, restore: 17 swings and 1 session came back identical.
- Offline: the app opened, broke down a new swing, and showed Practice and Progress.
- Update from the published version: a swing it had marked with two false faults became 10 out of 10, still left-handed.
- Wide screen (1280 across): Library, Analyze, Compare, Practice, Progress and camera all fit, no errors.
- Built-in pro: four swings, 10 out of 10 each. The see-through overlay of the pro lines up with the body.

### Not tested
- A real iPhone, a live camera with a real golfer, and real beeps and speech out loud. I used a pretend camera playing real swing videos.
- Every real swing I had was the same tour pro. Expect some goals to need adjusting on your own swings.

### How you can check it
1. On your phone, open SwingLab with a signal. It may reload itself once.
2. Open one of your swings: it should look exactly as you filmed it.
3. Open Practice, then Hands-free practice, prop up the phone and hit a ball.
4. Film a range session with several swings and check that it finds each one.

**Status:** published with this entry. If the live site shows a problem, a correction will be added above.

## 2026-12-27: Judge SwingLab against GolfFix, copy what it does well, and analyze lefty swings as filmed

**What you asked for.** Compare SwingLab with the GolfFix app, build into SwingLab what GolfFix does well, and analyze your left-handed swing exactly as you filmed it instead of flipping it to look right-handed.

**How I read it.** Copy the features, not GolfFix's words, pictures or brand. Your video is never mirrored; anything you're compared with (a pro, a drill picture, a camera guide) is turned to match *you* instead.

### Steps, in order
1. **Ran the existing automatic checks before touching anything**: 52 passed, 0 failed.
2. **Tried SwingLab on a real tour-pro video** (a free-to-use slow-motion clip on Wikimedia Commons, four swings). This was the first real test on slow motion, and it went badly: it found all four swings, but the breakdown failed on three and got the timing wrong on the fourth.
3. **Found the cause.** The body tracking was excellent. The step that decides *when* the swing starts, tops out and hits the ball assumed normal speed. In slow motion the takeaway begins so gently that the start was placed up to 2 seconds late, which then threw off impact.
4. **Split the analysis into small files** (`js/geometry.js`, `js/checks.js`, `js/faults.js`; `js/swing-analysis.js` now uses them) and rebuilt it around the pro's swings: 8 positions instead of 6, 36 checks instead of about 10, 46 body faults plus 2 rhythm faults. Each check has a goal range, a 0-100 mark, and a cost toward a score out of 10.
5. **Lefty as filmed** (`js/swing-analysis.js`, `js/pose.js`, `index.html`). Your video is never flipped. All wording uses your real left and right ("your right arm" is your front arm). When you compare with a right-handed pro, the *pro* is turned around. Your older swings that the app had flipped go back to the way you filmed them.
6. **Drew my own fault pictures** (`js/figures.js`): a "fault" and a "goal" figure for each body fault, turned left-handed for you.
7. **Added a real-swing test file** (`test/pro-swings.json`, `test/real-swing.mjs`): body points only, no video, from the free-to-use pro clip.
8. **Rebuilt the report** (`index.html`): score out of 10 with an explanation of how it's worked out, one main fix first, picture, drill, video search link, 8 step pictures, and rhythm split into back / pause / down.
9. **Added a Practice page** (`js/practice.js`): today's plan, focus drills, "Fix a bad shot" (10 bad shots, with how much each of your faults contributes), a beep trainer for a 3 : 1 rhythm, and one-minute basics.
10. **Added hands-free recording** (`js/handsfree.js`, `js/live-swing.js`): stand still over the ball, it beeps and records, then shows and speaks the result.
11. **Upgraded Compare** (`index.html`): both videos reach each position together even if one is slow motion; the matching pro loads by itself; optional body lines, hand path and start lines.
12. **Added a monthly report and score trend** (`js/month-report.js`, `js/history.js`) and **sharing** of a report picture or a slow-motion video (`js/share.js`).
13. **Added a free built-in pro** (`js/pro-clip.js`): four swings, downloaded only when you tap the button.
14. **Made every breakdown faster** (`js/pose.js`): the app was listening for each video picture after it had already arrived, and wasted time on about half of them. It now listens first.
15. **Updated the offline list** (`sw.js`) so the new files work with no signal, with a test that fails if one is ever left out.
16. **Fixed things I found while testing in the running app** (`index.html`, `js/handsfree.js`, `js/live-swing.js`): library cards squashed flat on a phone once there were many swings (this was in the published version too); several clips imported at once were saved but never broken down; the hands-free result panel covered the camera; a practice half swing was counted as a swing; drawings now turn with the video.

### Decisions I made without asking
- You are set as left-handed by default (Library, "..." menu, to change it).
- Your older swings that the app had flipped are put back the way you filmed them. The flip button in Compare is gone: only the pro is ever turned.
- Rhythm is reported on its own and does not change the score.
- Not copied from GolfFix: community and translation, Apple Watch, accounts and cloud, and a chat-style AI coach (it needs a paid service). Club-shaft checks (such as "laid off" or "across the line") are not in: my trial was only reliable on one slow-motion clip.

### What went wrong and how I fixed it
- The pro was wrongly marked for "falling out of the finish" because of a cut in the video. Cuts are now ignored.
- "Coming over the top" was a false alarm in 6 of 64 runs at ordinary phone speed. Now 0.
- Hands-free took 13 seconds to give a result. After step 14 and skipping the wait over the ball, about 4 to 6 seconds on this PC.
- An old breakdown with damaged data would have broken its report. It now asks you to run it again, and the old numbers are kept with the swing.

### What I ran, and the results
- Automatic checks: 122 passed and 16 passed, 0 failed.
- The pro's four swings in the running app: 10 out of 10 each. The same pro mirrored into a left-hander at normal speed (iron, front and behind): read as left-handed, not flipped, 10 out of 10. The published version marked three faults on those same two swings.
- Compare: both videos stayed within 4 thousandths of a second of each other.
- Hands-free with a pretend camera: a 2-ball round, a 5-ball focus drill, a 3-ball "slice" round; the half swing was ignored.
- Swings saved by the published version were upgraded on test copies: notes and tracking unchanged.

### Not tested
- A real iPhone, a real camera with a real golfer, and real speech and beeps out loud. Your own swings were never opened.
- The goals were tuned on one tour pro only, so expect some to need adjusting on real amateur swings.
- After the last edits: importing several clips at once, the swing name showing after a hands-free swing, the ghost overlay, backup and restore, offline use, range sessions, and the new pages on a wide computer screen.
- How long a full breakdown takes after the speed fix (it was 14 to 17 seconds before it).

### Found, not changed
- The body-tracking library (made by Google) sends about 100 bytes of usage counts to Google while it runs: library version, type of device, number of pictures and speed. No video, body points or account details. The published version does this too. It can be blocked with one line if you want.

### How you can check it
1. Double-click "Start SwingLab.cmd". This PC already runs the new version; your phone does not until it is published.
2. Open one of your swings: it should look exactly as you filmed it, and "right arm" should mean your front arm.
3. In a report, under "Compare with a pro", tap "Get the built-in pro", then open Compare.
4. Open Practice, then Hands-free practice, prop the phone or webcam up, and hit a ball.

**Status:** not committed and not published. A test entry named `swinglab-test` is still in the Claude sessions `launch.json` for the remaining checks.
