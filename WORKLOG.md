# SwingLab work log

Newest entry first. Old entries are never edited; corrections are added as new entries.

## 2026-12-28 (last one tonight): iPhone videos now play on your computer, and long videos are read better

**What you asked for.** You wanted to use SwingLab on your computer to get me some results, but it wasn't playing the videos you added.

**How I read it.** Make videos filmed on your iPhone work in SwingLab on this computer, without you having to change anything on the phone.

**What was wrong.** iPhones film in a format called HEVC. The browsers on this computer can play its sound but not its picture. SwingLab didn't notice. It opened a black picture, then said "This video couldn't be read" and not why. It isn't your videos: some laptops are sold with this format switched off.

### Steps, in order
1. **Checked the two videos you had added** (their format only). Both were iPhone HEVC. A test clip in the same format failed the same way in Edge and Chrome.
2. **Wrote a small program that runs SwingLab on this computer** (`SwingLab.pyw`). When you add a video the browser can't show, the program makes a copy it can show. The video never leaves this computer.
3. **Put a SwingLab icon on your desktop** (`set-up.ps1`, `swinglab.ico`). The same script puts the converter in place. It is ffmpeg, a free video tool that one of your other apps already had, so nothing was downloaded. It stays on this computer and isn't published.
4. **Taught the app to check each video first** (`index.html`). If it can't be shown, the app has it converted, or tells you to use the desktop icon. It no longer saves a blank swing.
5. **Ran your two videos through it.** That turned up two more problems, fixed in steps 6 and 7.
6. **Sound.** Newer iPhones save a second, "spatial" sound track that the converter can't read. In your shorter video it came first, so converting failed. It now uses the normal sound (`SwingLab.pyw`).
7. **Long videos.** Your 29-second video converted fine but got a nonsense breakdown (score 3, shoulders 186°). The app had graded you lowering the club and walking back to the phone. In a long video, its quick first scan looked only about four times a second and skipped past the real swing. Two changes fix that, on your phone too (`js/pose.js`, `js/swing-analysis.js`):
   - It looks ten times a second, then more closely wherever the hands moved fast. (After 40 seconds of video the looks get further apart.)
   - A good swing is no longer refused because the hands seem a hair too high at the strike.
8. **Small things.** `Start SwingLab.cmd` now does the same as the icon. The version number went up (`sw.js`). Outside this project, the setting Claude uses to preview SwingLab now starts the new program too (`launch.json`).

### Decisions I made without asking
- SwingLab on this computer keeps its own library. It doesn't share swings with your phone or with the website.
- iPhone "HDR" colours are turned into normal ones in the copy. Left alone, they look washed out on a normal screen.
- The closer look applies to short videos too, because a very fast swing can slip through there as well. Swings you already saved don't change unless you run their breakdown again.
- To test the fix, I copied your two videos out of the browser's storage on this computer. I looked at the numbers, not the pictures, and erased the copies afterwards.

### What went wrong, and how I fixed it
- My first test clip had no sound, so it failed differently from yours. A clip with sound showed the black picture you were seeing.
- The long-video fix took several tries. I tested each on 16 swings by other golfers, with 20 seconds of standing put in front. The version you had got 9 right.
  - A closer look where the hands moved fast: 13.
  - The search that range sessions use: 14, but it broke a slow-motion video that used to be right.
  - Ten looks a second: stopped early, because it had missed 5 of the first 14.
  - Ten looks a second plus the closer look: 13. The other change in step 7 brought it to 14, and that's what I kept.
- I also tried three extra rules against nonsense readings. Two didn't help a single video. The third threw out any swing where coming down takes much longer than going back. It helped one video, but it would have refused good iPhone clips where the slow motion starts at the top of the swing. I left all three out, and added a test with that kind of clip.
- I had tried the desktop icon before taking out that third rule, so your computer could have kept the older file. I raised the version number once more (to 19) and checked that an older copy then fetches the final files.

### What I ran to check it, and the results
- **The real program, in Edge and Chrome,** with clips made to match iPhone videos. Each good clip was converted and got a breakdown. The three single clips also played, the right way up.

  | What I added | Result |
  |---|---|
  | A 7-second clip | converted in about 2 seconds, score 7.9 |
  | A clip with 240 pictures a second (iPhone slow motion) | converted in about 15 seconds, score 8.3 |
  | A range session with 3 swings | all 3 found, scores 8.5, 8.9 and 8.4 |
  | A pro clip to compare with | converted and ready to compare |
  | A broken file | a message, and nothing saved |
- **Your two videos.** Both play and get a sensible breakdown. The long one took about 10 seconds to convert.
- **The website.** It turns an iPhone clip away with the new message, and saves and sends nothing.
- **Finding the swing,** in 44 test videos where I know the right moment:

  | Videos of other golfers | Right before | Right now |
  |---|---|---|
  | 16 short clips | 13 | 14 |
  | The same 16, after 20 seconds of standing | 9 | 14 |
  | 12 in slow motion | 9 | 11 |

  Of the 5 it still misses, 2 get a message instead of a breakdown. The other 3 are one difficult clip in its three versions, where it puts the strike about a quarter of a second late.
- **The desktop icon.** It opened SwingLab in about 2 seconds. Opening it again just opens another window.
- **Slow motion that starts partway through the swing,** as iPhones often save it. I made such clips from the slow-motion videos' body points. The new version read as many or more of them right than the old one, wherever the slow part started.
- **Automatic tests.** All 163 passed. I also broke the converter and the new reading steps on purpose, one at a time, 7 ways in all. A test caught each one.

### What I saw on the live site after publishing
- Every published file matched mine.
- A browser that still had the old version updated itself, kept its saved swing, read a new one, and opened without a connection.
- An iPhone clip added in Edge on this computer got the new message, and nothing was saved.

### Not tested
- This version on a real iPhone.
- Videos from other phones, or saved by other apps.
- Swings brought over in a phone backup. Only videos you add are converted, so those still won't show their picture on this computer.

### How you can check it yourself
1. Double-click the SwingLab icon on your desktop.
2. Choose **Import video** and pick a video from your iPhone. It says it's converting, asks for the club and camera angle, and then breaks the swing down.
3. On your phone, open a swing you saved from a long video and tap **Run the breakdown again**.

## 2026-12-28 (late night): Shoulder and hip turn, read better or not graded at all

**What you asked for.** The app said your shoulders turned about 47°, then only 12° on a slow-motion video, with your hips at 3°. You thought it wasn't picking up your turn, and wondered if the lighting or something else was to blame. You shared the first video.

**How I read it.** Find out why the turn reads too low. Fix it if the app is at fault, and say so plainly if it's the filming.

**What I found.** You were right. By eye, the turn in your video is a full one. The app read it wrong.

### Steps, in order
1. **Measured your video the way the app does.** I got the same kind of number: 37° to 46°, and 44° in the app itself.
2. **Looked for the cause.** The tracker (the part that finds your joints in each picture) also has to guess which shoulder is nearer the camera. Near the top one shoulder is hidden, and that guess goes wrong. Proof: the same swing, mirrored, can give a completely different number (78° and 8° for one golfer).
3. **Checked other golfers**, so I wouldn't tune this to one video: 15 free clips, yours, and the tour pro. I judged each by eye. The old way was more than 20° off on 8 of 20 swings, almost always too low.
4. **Changed how the shoulder turn is read** (`js/checks.js`). It now uses how much of the shoulder line still points at the camera, at its largest on the way back. The old way read it at one moment, often just as the tracker lost a shoulder.
5. **It no longer grades a number it can't trust** (`js/checks.js`, `js/swing-analysis.js`). The turn is then left out of the score, and a note under the score says why.
6. **Hip turn** comes from the same guess, so it's only graded when the shoulders could be followed (`js/checks.js`).
7. **Practice** (`js/handsfree.js`) used to say "Move the phone" whenever a check was missing. Now it only says that when the angle really is wrong.
8. **Raised the version numbers** (`js/swing-analysis.js`, `sw.js`). Swings you already saved are measured again when you open the app. You don't have to import them again.

### Tried, and not used because it didn't help
- Brighter pictures, more contrast, zooming in, tilting, looking at each picture fresh, and the tracker's second guess at depth.
- Slow motion isn't the cause: the tour pro's clips are slow motion too, and read fine.
- Poor light isn't the main cause. Darkening five other clips changed the number by 2° to 16°. Dark long sleeves lowered it on two of three.

### Decisions I made without asking
- A full turn (75° or more) counts. A shorter one only counts if your shoulders also look about as wide in the picture as that turn would make them.
- Under 45° never counts. Nobody gets their hands to the top on so little turn.
- A hip number more than 70° behind the shoulders never counts either.
- The price: some turns that really are short will be "not graded". In my test about half were. I chose that over blaming a good turn.
- Leaving out a check costs no points, so some scores go up a little.

### What went wrong, and how I fixed it
- My first limit was too strict. It would have thrown out 14 of 20 moments partway back, where golfers really had turned only about 55°. I loosened it.
- Trying it in the real app showed an indoor clip still blamed for a "37°" turn. That is why the 45° rule exists.
- Two of my tests used a drawn golfer that no real person could match. I made it realistic.
- One new test passed even without the rule it was meant to check. I fixed it, then removed each rule in turn and saw a test fail every time.

### What I ran to check it, and the results
- **32 readings of 16 swings** (each as filmed and mirrored), old against new: the turn was blamed 24 times before and 6 times now. The 6 roughly fit what I see in the pictures. 12 are "not graded".
- **In the real app, 11 of those swings plus two slowed down:** a short shoulder turn was blamed 7 times before and 2 times now. One of the two is about right. The other, an old dark clip, still reads too low (55°, and I'd say 75°). Two more clips couldn't be read at all, before or after.
- **Your video:** before 44° and 21°, both marked as faults. Now neither is graded, and the note says why.
- **Tour pro:** 93° to 106°, right- and left-handed. The same swings with half the turn read 48° to 57° and are marked as short.
- **Automatic checks:** 136 and 20 passed, 0 failed.

### What I saw on the live site after publishing
- The new version was live after about a minute, and all the app's files there match mine.
- Before publishing, I saved a misread swing on the live site in a throwaway browser (25° and 18°, both marked as faults). After the update it was "not graded", with the reason. Swings, names and videos were all kept.
- With no connection, the app opened and broke down a new swing normally (87° shoulders, 49° hips).
- Everything I made from your video for testing (pictures, copies, measurements) is erased.

### Not tested
- Your slow-motion video. I haven't seen it. A slowed-down copy of the first one gave the same answer.
- A film of someone whose turn really is short. I only simulated that.
- A real iPhone.

### How you can check it yourself
1. Open SwingLab, wait a minute, close it and open it again to get the update.
2. Open the two swings that said 47° and 12°. The false "Short shoulder turn" should be gone from the first one. If the second still shows a number, compare it with what you see at the top.
3. Film one swing in short sleeves with more light, down the line, and see if you get a number.

## 2026-12-28 (night): Hands-free tells you what it sees, and the camera always closes

**What you asked for.** Filming yourself hands-free was clunky. You couldn't tell if you were in frame or if a swing was captured, the buttons seemed dead, and the camera wouldn't close. You added that with the screen facing away from you, you need another way to know you're in frame.

**How I read it.** The phone has to tell you everything out loud, because you often can't see the screen. The buttons and the X have to work whatever state the phone is in. No swing may disappear without a word.

### Steps, in order
1. **Looked for the cause by breaking the old version on purpose**, with a pretend camera showing a real golfer swinging at real speed. I found six ways it could get stuck:
   - Tapping the red button that showed while hands-free was still loading left it half in both modes. The other buttons did nothing, and Finish threw the video away. This fits what you described best.
   - The X waited for the phone to report "recording stopped". iPhones sometimes never send that report, and then the camera could not be closed.
   - After the screen locked or another app opened, the camera stayed off without a message.
   - The same when the phone took back the app's graphics memory: it "saw" nobody from then on.
   - A recorder that didn't start gave no message.
   - A swing that couldn't be read was deleted.
2. **Closing no longer waits for anything** (`index.html`). The camera opens in the right mode from the first moment, and buttons that can't do anything are hidden or grayed out. All buttons are at least 48 pixels high (they were 32 to 37).
3. **It recovers by itself** (`index.html`, `js/pose.js`): the camera and the body tracking start again after a lock, a call or another app. A recording that never reports its end is saved after 3 seconds.
4. **It talks you into the frame** (`js/handsfree.js`, `js/live-swing.js`, `js/swing-analysis.js`): "Move away from the phone", "I can't see your feet", "Move to your left", and then "You're in frame." Every message is also a beep, big words and a colored edge.
5. **It tells you about every swing:** "Recording", "Got it", then the result.
6. **Swings are never thrown away.** One that can't be read is saved, and the round's summary says why (`js/practice.js`).
7. **Raised the app's version number** (`sw.js`) so phones pick up the change.

### The beeps
| Beep | Meaning |
|---|---|
| One low | Something is wrong with the framing |
| Two rising | You're in frame |
| One long, high | Recording: swing when you're ready |
| Two quick, high | Got it, the swing is caught |
| One medium | The result |
| Two falling | A problem: not recorded, or saved but not readable |

### Decisions I made without asking
- With the voice on, your music pauses while hands-free is open. That is the price of beeps that sound even when the iPhone is on silent. The spoken words may still need silent mode off.
- The golfer can now be smaller in the picture. The old limit of 40% of its height was too strict: a tour pro's score didn't change at a quarter of that. The new limit is 25%.
- Waggling the club no longer stops it from recording. It watches for steady hips instead of steady hands.
- When it isn't sure which way you're facing, it says "Stand right in front of the phone" instead of guessing left or right.
- Hands-free remembers whether you used the front or the back camera.
- It watches again only after a swing has been read (about 5 seconds here), so wait for "Recording" before you swing.
- Other breakdowns wait while the camera is open.

### What went wrong, and how I fixed it
- My first version was silent for several seconds at the start, because the first look through the camera freezes the app briefly and my own pause rule doubled that. Fixed.
- Someone turned away from the camera got the wrong direction. Now it doesn't guess.
- With the head cut off, the tracking sees nobody. "Come closer" was wrong advice there, so it now says to stand about ten feet away.
- Locking the phone twice in one round counted as "can't record". Fixed.
- Three of my tests were wrong themselves: places that weren't really out of frame, a pretend camera that slowed down along with the app, and a drawn figure the tracking can't read.

### What I ran to check it, and the results
- The faults above, one by one, old against new: the X closes in 0.1 to 0.4 seconds in every case, and no swing is lost any more.
- Every button at four stages, on six screen sizes: all react, none is covered.
- Standing in eight wrong or right places, two camera angles, right- and left-handed: the advice was right each time.
- Whole rounds: a drill, Finish while a swing is being read, an unreadable swing, walking off and coming back, 27 seconds over the ball.
- Slow phones: at 0.4 seconds a look the swing is still caught, but reading it takes about 30 seconds. It then says "Still reading".
- One swing and Range session: both work, also when the phone never reports the end of a recording.
- Automatic checks: 133 and 20 passed, 0 failed. Earlier tests on saving, naming, touch and phone layout: all passed. On a PC, every other page is identical to the published version.

### What I saw on the live site after publishing
- The new version was live after 38 seconds, and all the app's files there match mine.
- An update from the version before kept the swings, their names and videos.
- Hands-free worked start to finish, with and without a connection. The X closed the camera in 0.1 seconds, and the swing was still there after reopening.

### Not tested
- A real iPhone. Most likely one of the faults above is what you ran into, but I can't prove which one.
- How loud the voice and beeps are from the ball, outside. I can't hear them.

### How you can check it yourself
1. Open SwingLab, wait a minute, close it and open it again to get the update.
2. Turn silent mode off and the volume up. Tap Record, prop the phone up with the back camera toward you, and step back.
3. Follow the voice until you hear "You're in frame". Set up, wait for "Recording", then swing.
4. You should hear "Got it" within a few seconds after the swing, and then the result.
5. Lock the phone halfway, unlock it, and check that the camera comes back. Then close it with the X.

## 2026-12-28 (evening): Fix lost changes, and ask for club and camera angle first

**What you asked for.** You found where to change the name, but a pop-up said it couldn't save, "or like a blob or something". The club and camera angle you chose didn't show either. You want those to be the first choices, before the video breaks down.

**How I read it.** Fix the failed save, for swings you already have too. Then ask for name, club and camera angle before a swing's first breakdown, and make sure the breakdown uses them.

### Steps, in order
1. **Found the save problem.** Every small change saved the whole video again along with it. When a phone refuses that second save, the name, club, angle and report are all lost. The app's message for that is "Save failed: Error preparing Blob/File data" ("blob" is a programmer's word for a file such as a video).
2. **Each video is now saved once and never rewritten** (`index.html`). Names, clubs, angles and reports are saved separately, in a small record of their own. This also covers swings you already have, and none of their videos had to be moved.
3. **A save only counts once it is really finished** (`index.html`). Before, a save could fail late without any message.
4. **Found the camera angle problem.** "Camera view" under Notes & settings was only a label. The breakdown never looked at it.
5. **A new panel asks first** (`index.html`): name, club and camera angle, then "Start the breakdown". With several swings it goes one by one, each starting from the previous one's club and angle, or tap "Same for the rest". The X keeps the swing without a breakdown.
6. **The angle you pick is now used**, wherever you pick it (`index.html`). Library cards show the club and angle.
7. **A warning when the angle you pick clearly doesn't match the video** (`js/swing-analysis.js`, `index.html`), with one tap to fix it. I added it because a tour pro's perfect 10 drops to between 0 and 5 when graded for the wrong angle.
8. **Raised the app's version number** (`sw.js`) so phones pick up the change.

### Decisions I made without asking
- If you skip the angle, or tap "Not sure", the app works it out itself, as before.
- For swings where you had already set a camera view that the report ignored, the report now follows it.
- I removed the "Other" camera view, because the breakdown can only grade the two angles.
- Hands-free practice doesn't ask, because you are standing over the ball.
- Pro swings you import ask too. The built-in pro swings don't.
- For one long video, the app finds the swings first and then asks, so you can name each one.

### What went wrong, and how I fixed it
- My own review found five problems before publishing. The panel could be too tall for a sideways phone. A long video could interrupt a panel you were filling in. A long recording on a full phone would have claimed to be saved. Tapping the name didn't select it. The hint "Phone behind you" was unclear. All are fixed.
- Three test runs failed because of the tests, not the app: a stand-in that refused a save too early, a measurement off by a third of a pixel, and two versions of the app sharing one storage.

### What I ran to check it, and the results
- The problem first, on the version you had: with the picked file cleared away, name, club and angle were lost after reopening. The new version keeps all three.
- Asking first and saving: 24 of 24 passed. Old swings, split videos, closing half-way, backups and a full phone: 16 of 16. Both ran with every second save of a video refused, which is stricter than a real phone.
- Earlier tests: naming 14 of 14, numbering 15 of 15, touch 16 of 16, phone 10 of 10. Automatic checks: 133 and 16 passed, 0 failed.
- PC compared with the published version: only the Library cards and the settings text changed.

### What I saw on the live site after publishing
- 35 of the 36 live files are identical to what I published. The other one is `.gitignore`, a housekeeping file the site never shows.
- I used a throwaway browser that had the old version and two saved swings. The app updated itself and kept both, with their videos whole. A new name, club and angle on an old swing were still there after reopening, with no error message. A new clip asked first, then ran the real breakdown. All of it worked again with no connection.
- That breakdown ended in "Couldn't follow your hands", as expected: my test golfer is a stick figure.
- These results were added right after publishing and went out in a second, log-only update.

### Not tested
- A real iPhone. The message you described matches this fault, and people report it on current iPhones, but I couldn't see the exact message on your phone. So this is the most likely cause, not a proven one. Either way, changing a name, club or angle no longer touches the video.
- A real person's swing through the new panel. The body tracking itself didn't change.

### How you can check it
1. On your phone, open SwingLab with a signal. It may reload itself once. If importing a swing doesn't ask for the club and camera angle, close the app fully and open it again after about ten minutes.
2. Import a swing, pick the club and camera angle, then tap "Start the breakdown".
3. Change its name, close the app fully and open it again. The name, club and angle should still be there.
4. Changes that failed to save before this update can't be brought back, so set those once more. In my test the failed saves did not harm the videos.
5. If a "couldn't save" message shows again, take a screenshot. The exact words tell me what refused it.

**Status:** published.

## 2026-12-28 (later): Number swings that would share a name

**What you asked for.** "Yes, number them": add a number automatically when two swings would get the same name.

**How I read it.** No two swings should ever show the same name, however they got it. That includes swings already in your Library.

### Steps, in order
1. **Found every place a swing gets its name**: importing, recording, splitting one long video, renaming, and restoring a backup.
2. **Added one rule they all use** (`index.html`): the first swing keeps the name, and later ones get "#2", "#3" and so on. For example "Swing · Dec 27, 5:10 PM" is followed by "Swing #2 · Dec 27, 5:10 PM", and a second "7 iron" becomes "7 iron #2".
3. **Swings already saved** are numbered when the app opens (`index.html`). Only names that clash change; the oldest keeps its name.
4. **Raised the app's version number** (`sw.js`) so phones pick up the change.

### Decisions I made without asking
- In names the app makes up, the number goes near the front, because the narrow lists in Compare on a phone cut off the end.
- For the same reason, swings the app splits from one video are now called "Range #1 · Dec 27, 5:10 PM". Ones you already have keep their old names, with the number at the end.
- When you import several clips at once, the one filmed first is handled first, so "#2" is the later swing. If the clips carry exactly the same time, the app can't know which came first and uses the order they arrive in.
- If you type a name that another swing already has, it gets a number too.

### What went wrong, and how I fixed it
- Two checks of the video splitting came back empty at first. My stand-in for finding the swings had not taken effect, so the real search ran on a stick figure and found nobody. I corrected the test, and both checks then passed. The app was not involved.

### What I ran to check it, and the results
- Automatic checks: 132 passed and 16 passed, 0 failed.
- Numbering, in a throwaway browser at iPhone size: 15 of 15 passed. They cover saved swings, importing together and later, clips chosen in the wrong order, files with their own names, renaming, splitting, and restoring a backup.
- The naming tests (14 of 14) and touch tests (16 of 16) from the last two updates still pass.

### What I saw on the live site after publishing
- 35 of the 36 live files are identical to what I published. The other one is `.gitignore`, a housekeeping file the site never shows.
- I used a throwaway browser that had the old version and two saved swings with the same name. The app updated itself, kept both swings, and renamed the second one "Swing #2". A third became "#3", and a fourth, added with no connection, became "#4". No errors.
- The no-connection check stopped the first time, because my script expected a score for a swing that had no breakdown. I fixed the script and the check then passed. The app was not involved.
- These results were added right after publishing and went out in a second, log-only update.

### Correction
- Above I wrote that "#2" is the later swing when you import several clips at once. That is only true if the phone passes along when each clip was filmed. With iOS 16, Safari was reported to pass the moment you picked the file instead. A 2023 comment on that report says it is believed fixed in iOS 17. The report (WebKit bug 232561) is about photos and doesn't mention videos.
- Either way the numbers are different. For separate clips, look once to see which swing is which.
- Swings the app splits from one video are always numbered in the order they happen. I confirmed that in the code.

### Not tested
- A real iPhone, including what date it passes along for a video.
- Your own swings. They are only on your phone.

### How you can check it
1. On your phone, open SwingLab with a signal. It may reload itself once. If nothing changed, close it fully and open it again after about ten minutes.
2. In the Library, find two swings that had the same name. One of them now has "#2".
3. Give a swing a name that another one already has and tap Save. It gets a number.

**Status:** published.

## 2026-12-28: Name a swing after importing it

**What you asked for.** You uploaded two swings taken back to back, split them, and can't tell them apart. Is there a way to name swings after they are imported?

**How I read it.** Make naming a swing quick and easy to find, and make sure names can tell two swings apart. The app already had a name box, but it was hidden under "Notes & settings".

### Steps, in order
1. **Found why the two looked the same**, by recreating both ways it can happen. Two clips imported separately get the same name when they carry the same date and time. One video split by the app's "Range session" gets names ending in "#1" and "#2", but the end of the name was cut off.
2. **Names now show in full** on the Library cards, on up to two lines (`index.html`). The cut-off was my mistake: the narrower cards from the last update caused it.
3. **Tap a name in the Library to change it** (`index.html`). A small pencil marks it. A panel opens with the old name selected, so typing replaces it.
4. **The same pencil sits next to the name above each video** in Analyze and Compare (`index.html`), so you can watch a swing and name it right there.
5. **The message after an import** now says "Tap a name to change it" when there are several swings (`index.html`).
6. **Raised the app's version number** (`sw.js`) so phones pick up the change.

### Decisions I made without asking
- Tapping a name now opens the naming panel instead of the swing. Tapping the picture or "Report" still opens the swing.
- A blank name keeps the old one.
- The box called "Title" under "Notes & settings" is now called "Name", because it is the same thing.
- I did not make the app number same-named swings by itself, because you didn't ask for that.

### What went wrong, and how I fixed it
- Two test runs failed because my test server turned connections away when two browsers loaded at once. I made it hold more connections, and both runs then passed. The app was not involved.

### What I ran to check it, and the results
- Automatic checks: 132 passed and 16 passed, 0 failed.
- Naming, with real taps and typing in a throwaway browser at iPhone size: 14 of 14 passed. They cover saving, cancelling, a blank name, odd characters, a very long name, the Library refreshing while you type, reopening the app, Analyze, Compare, and importing two clips.
- The touch tests from the last update: 16 of 16 still pass.
- PC compared with the published version: only the names, the card height and the width of the swing lists changed. Videos, buttons and the report are where they were.

### What I saw on the live site after publishing
- 35 of the 36 live files are identical to what I published. The other one is `.gitignore`, a housekeeping file the site never shows.
- In a throwaway browser, a copy with the old version updated itself and kept its saved swing. Naming that swing worked and stayed after reopening, both with a connection and with none. No errors.
- These results were added right after publishing and went out in a second, log-only update.

### Not tested
- A real iPhone, including how its keyboard behaves with the naming panel.
- Your own two swings. They are only on your phone, so I recreated the problem with made-up ones.

### How you can check it
1. On your phone, open SwingLab with a signal. It may reload itself once. If nothing changed, close it fully and open it again after about ten minutes.
2. In the Library, tap the name under one of the two swings, type a new one and tap Save.
3. To see which swing is which first, open one, watch it, then tap the pencil next to its name above the video.

**Status:** published.

## 2026-12-27 (late night): Published the phone layout

**What you asked for.** "Yes, when making the updates go ahead and publish them."

**How I read it.** Publish the phone layout described in the entry below now. From here on, when you ask for a SwingLab change, publish it once its checks pass, without asking again.

### Steps, in order
1. **Checked what would go public**: only the files named in the entry below, with no personal details or keys in them. GitHub had nothing newer than this PC.
2. **Installed the live version in a throwaway browser** with a made-up swing saved in it, to watch the real update happen.
3. **Published** (`git push` to the main branch, which the live site is built from).

### Decisions I made without asking
- I limited the new "go ahead and publish" rule to changes you ask for in SwingLab. I will still ask before publishing your other apps, or anything unusual such as real videos.

### What I ran before publishing, and the results
- Automatic checks: 132 passed and 16 passed, 0 failed.

### What I saw on the live site after publishing
- 35 of the 36 live files are identical to what I published. The other one is `.gitignore`, a housekeeping file the site never shows.
- In the throwaway browser the installed copy updated itself to the new layout just by being opened. The saved swing was still there with the same score (6.6), and a stand-in for another app's stored data was untouched.
- Scrolling with a finger, "Video" and "Back to report" worked on the live site, both with a connection and with none. No errors.
- I also read up on whether Safari's own toolbar could cover the new menu. The page already uses the sizing that is recommended to avoid that. This is from reading, not from a test.
- These results were added right after publishing and went out in a second, log-only update.

### Not tested
- A real iPhone, as before.

### How you can check it
1. On your phone, open SwingLab with a signal. It may reload itself once. If it still looks the same, close it fully and open it again after about ten minutes.
2. The menu should be fully visible along the bottom: above Safari's own bar, or above the home bar if SwingLab is on your Home Screen.
3. Then try the steps in the entry below.

**Status:** published.

## 2026-12-27 (late night): More room on the phone

**What you asked for.** The menu (Library, Analyze, Compare, Practice, Progress) feels awkward and squeezed at the top, and there isn't enough space, partly because the Analyze video stays on screen and takes up about half of it. You also said the left-handed swing now looks fixed.

**How I read it.** Change the phone layout only: move the menu somewhere roomier, and let the video get out of the way while you read. Leave the PC layout, the scores and the advice alone.

### Steps, in order
1. **Measured the old layout** at a common iPhone size (390 wide, 844 high). The video and its buttons were pinned over 54% of the screen, which left the report a strip 332 high for about 3,550 of content. Each menu button was 71 wide and 37 high.
2. **Moved the menu to the bottom** (`index.html`), with an icon over each word, clear of the iPhone's home bar. Each button is now 78 wide and 60 high.
3. **Analyze and Compare now scroll as one page** (`index.html`). The video starts at the top, larger than before (380 high instead of 304), and slides away as you scroll. While you read, the report gets 783 of the 844.
4. **Added one floating button so the video is never far away** (`index.html`). "Video" takes you up to it, and "Back to report" returns you to the exact spot you left. "Show me on the video" also takes you up and offers the way back.
5. **A finger on the video** (`index.html`): up or down scrolls the page, across moves through the swing, a tap plays or pauses. While drawing, the page stays still.
6. **Library** (`index.html`): two swings per row instead of one very large one, and the Record and Import buttons fill the width.
7. **Raised the app's version number** (`sw.js`) so phones pick up the change. Text that was added to the entry below after the last publish goes out with this one.

### Decisions I made without asking
- A video stops playing once you scroll it out of sight.
- Opening or picking a swing always starts at the top. Leaving Analyze for another page and coming back keeps your place.
- In the Library, the Record and search rows now scroll away with the list instead of staying pinned.
- To trim a clip on the phone, you now go between the video and the trim buttons with the floating button, because both no longer fit on the screen at once.
- On a PC nothing looks different. Two small behaviors changed there: the report starts from the top when you pick another swing, and dragging mostly up or down on the video counts as a click (play or pause) instead of nudging the swing.

### What went wrong, and how I fixed it
- On a small iPhone the delete button on each Library card was slightly cut off. The three buttons now share the card's width.
- If you turned the phone sideways while "Back to report" was showing, it would have appeared in the side-by-side layout, where it doesn't belong. It now shows only in the upright layout.
- My first touch test failed because its swipe never reached the page. That was the test, not the app. I rewrote it to send finger movements one at a time.
- One comparison run stopped because my test server dropped a download. I ran it again and it finished.

### What I ran to check it, and the results
- Automatic checks: 132 passed and 16 passed, 0 failed.
- Real touch swipes and taps in a throwaway browser at iPhone size: 16 of 16 passed. They cover scrolling, moving through the swing, playing, drawing, the menu, and going to the video and back.
- 10 more checks passed: the home bar, a breakdown from start to finish, the tips, the camera screen, Notes, and a small phone on its side. For the breakdown I replaced the video reading with a short wait, because the test swings are stick figures.
- PC compared with the published version: 8 screens at 2 window sizes, no element moved and the pictures are identical. The same comparison at phone size reported everything as changed, so it does notice differences.
- Looked at the Library at four phone widths from 360 to 430, and at Analyze on a small phone and on an iPad-size screen.

### Not tested
- A real iPhone. The tests used a PC browser set to iPhone sizes, and Safari can behave differently.
- All test swings were made-up stick figures, not real videos.

### How you can check it
1. On your phone, once this is published: the menu is along the bottom.
2. Open a swing and scroll. The video slides away and the report fills the screen.
3. Tap "Show me on the video", then "Back to report". You should land where you were.
4. Slide a finger up the video (the page scrolls), then across it (the swing moves).

**Status:** finished on this PC, not published yet.

## 2026-12-27 (night): Published the left-handed fix

**What you asked for.** Publish the fix described in the entry below to the public GitHub project and the live site, so it reaches your phone.

**How I read it.** Publish exactly what that entry describes, once, with nothing added.

### Steps, in order
1. **Checked what would go public**: only the files named in the entry below, with no personal details or keys in them. GitHub had nothing newer than this PC.
2. **Installed the live version in a throwaway browser** with a left-handed swing it had graded as right-handed, to watch the real update happen.
3. **Published** (`git push` to the main branch, which the live site is built from).

### Decisions I made without asking
- None.

### What I ran before publishing, and the results
- Automatic checks: 132 passed and 16 passed, 0 failed.

### What I saw on the live site after publishing
- The live files are identical to the ones on this PC (29 of 29 compared).
- In the throwaway browser the app updated itself with one extra reload. The saved left-handed swing went from "right-handed, Bent left arm at the top 0/100" to left-handed with no arm or foot fault. It then opened with no signal, without errors, and a stand-in for another app's offline copy was still there.
- These results were added after publishing, so the public copy of this log gets them with the next update.

### Not tested
- Your friend's video and a real iPhone, as before.

### How you can check it
1. On your phone, open SwingLab with a signal. It may reload itself once. If it still looks the same, close it fully and open it again after about ten minutes.
2. Open your friend's swing. Under "Camera angle and re-checking" it should say "Left-handed swing", and the marks against the left arm and the right foot should be gone.

**Status:** published with this entry. If the live site shows a problem, a correction will be added above.

## 2026-12-27 (evening): A left-hander's swing was graded as right-handed

**What you asked for.** Your left-handed friend's swing got 4/100 because the left arm folds at the top, and 0/100 because the right foot stayed flat. For a left-hander those are normal: the left arm and left foot are the back ones. Stop grading left-handers as if they were right-handed.

**How I read it.** Fix how the app decides which hand someone plays, make the back-foot mark fair, and have swings that are already saved correct themselves. Below, "front" means the side nearest the target (the right side for a left-hander) and "back" means the other side.

### Steps, in order
1. **Found the cause** (`js/swing-analysis.js`). The app decided the hand from which way things move across the screen. That only works when the camera stands in the usual spot. Filmed from the target side, or from behind the golfer's back, everything moves the other way, so a left-hander was read as right-handed and the wrong arm and foot were marked. Four left-handed test swings seen from the other side got the same two false marks: 0/100 for the folding left arm and 0/100 for the right foot.
2. **The hand is now read from the body** (`js/swing-analysis.js`, `js/checks.js`, `js/geometry.js`): which way the chest turns, which heel comes up at the finish, and which arm folds at the top.
3. **Fixed a second cause of "foot stayed flat"** (`js/checks.js`). The app compared where the heel was on the screen at setup and at the finish, so a phone that moved during the swing could make a raised heel look flat. It now takes the phone's own movement out first.
4. **Comparing with a pro** (`js/swing-analysis.js`, `index.html`). The pro is now turned by the way you move on the screen, so both always swing the same way.
5. **A way to correct the hand yourself** (`index.html`, `js/pose.js`): "Wrong hand? Change it here" under "Camera angle and re-checking", and an "It's left-handed" button in the yellow note. The choice is kept when you run the breakdown again.
6. **Saved swings correct themselves** the next time the app opens (`js/swing-analysis.js`, `index.html`). If one had been turned around only because of the wrong reading, it goes back to how it was filmed.
7. **Added five automatic checks and widened one** (`test/analysis.test.mjs`, `test/real-swing.mjs`), and raised the version number (`sw.js`) so phones pick up the new files.
8. **Stopped SwingLab's updates from clearing your other apps' offline copies** (`sw.js`). Your apps share one web address, and each SwingLab update deleted every offline copy saved there, not just its own. An app that loses its copy can't open without a signal until its own next update.

### Decisions I made without asking
- I added the hand choice in step 5. You didn't ask for it, but no automatic reading is right every time, and without it you would be stuck with a wrong one.
- I also made the fix in step 8 without being asked, because publishing this update would have set that problem off again.
- If you pick a hand but the body clearly shows the other one, the app treats the video as mirrored: the wording changes, the marks don't.
- Filmed from the target side, the back heel gets no mark, because the front foot hides it.
- To test on real swings I used one of your own swing videos that was already on this PC. It never left the PC. I also used free clips from the web without saving the videos; small stills and body points from them are in a temporary folder. None of this is in the project.

### What went wrong and how I fixed it
- My first hand rule misread a one-arm drill. The finish now counts for less.
- My first heel fix missed a foot that really was flat, because the front ankle is partly hidden at setup. It now checks the back toe as well.
- One of the new checks failed when the picture zoomed in a little during the swing. I lowered one limit and it passes.
- Picking a hand also locked the camera angle. I found that when re-reading my changes and fixed it.

### What I ran, and the results
- Automatic checks: 132 passed and 16 passed, 0 failed. Six of them fail on the published version, as they should.
- Hand read correctly on 70 test swings, half of them seen from the other side: 35 in the published version, 68 now. Both misses are one clip that starts with the club already at the top.
- With body faults added on purpose: 736 of 736 right. With the tracking badly shaken: 488 of 492.
- Back heel, mostly with the phone moved on purpose: false "needs work" marks went from 102 to 2 out of 323. Flat feet it missed went from 91 to 17 out of 357, nearly all with big phone movements.
- In the running app at phone size: a left-handed swing that the published version had saved as right-handed, with "Bent left arm at the top" 0/100, corrected itself on opening and the mark was gone. The hand buttons, the pro comparison and a full breakdown of a real left-handed swing worked.
- Rehearsed the update from the published version in a throwaway browser: the saved left-handed swing corrected itself, SwingLab then opened with no signal, and a stand-in for another app's offline copy survived. With the old cleanup line that copy was deleted.
- That real swing gets the same marks as in the published version, so swings that were already read correctly are not disturbed. Two breakdowns of the same video gave 6.2 and 6.4, because the body tracking is not identical every time. I left that as it is.

### Not tested
- Your friend's video, because it is only on your phone, and a real iPhone.
- A real left-hander filmed from the target side. The closest I had was one real right-hander filmed from there, mirrored into a left-hander. The other "other side" swings were made by the computer from normal videos.
- Whether an earlier SwingLab update cleared any of your other apps on your phone. I only saw it happen in a test browser.
- Still a weak spot, as before: filmed from behind the golfer's back, the body hides the front arm, so its "bent arm" mark can be wrong.
- Seen but not changed: Lamp and Prepwise have the same cleanup line as in step 8. Fix it the next time each one changes.

### How you can check it
1. Once this is published, open SwingLab on your phone with a signal. It may reload itself once.
2. Open your friend's swing. Under "Camera angle and re-checking" it should say "Left-handed swing", and the marks against the left arm and the right foot should be gone.
3. If it still says right-handed, tap "It's left-handed" in the yellow note, and tell me, because it means the app misread that video.

**Status:** finished on this PC, not published yet.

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
