# MemoPatterns

A Windows and macOS desktop app for spaced repetition of coding problems. It works offline and accepts any website, book or personal collection as a source.

## Install MemoPatterns

Close any running copy before installing or updating. MemoPatterns allows one active instance on your library. Your SQLite database lives outside the installation folder.

- **Windows x64** — Open `MemoPatterns-1.7.2-Windows-x64-Setup.exe` and follow the installation wizard. The installer is unsigned. For a portable copy, extract the entire Windows ZIP and open `MemoPatterns.exe` inside the extracted folder.
- **macOS on Apple Silicon (arm64)** — Open `MemoPatterns-1.7.2-macOS-arm64.dmg`, drag MemoPatterns to Applications, then eject the disk image. The app is ad hoc signed and has no Apple notarization. macOS may block the first launch. Use **Command** in place of **Ctrl** for the shortcuts below, with **Command+Shift+Z** for redo.

## Appearance

Open **Settings** at the bottom of the sidebar or press **Ctrl+,**. Under **Appearance**, choose **Midnight** for a dark workspace, **Classic** for a light one, or **Tiger Aqua** for a Mac OS X Tiger–inspired look with blue waves, glossy buttons and pinstripes. Each selection takes effect immediately. Choose **Done** to return to your work.

New libraries start in Midnight. Updating preserves your existing choice. Your theme stays on this device across restarts and Excel restores.

![Theme previews in Settings with Tiger Aqua selected](docs/appearance.png)

![A sample review queue in Tiger Aqua](docs/tiger-aqua.png)

## First session

1. Choose **Add problem** or press **Ctrl+N**. Paste a URL or type a title and source. Check the first solve date, which defaults to today. Write your **Key insight** in your own words. It is required when adding or editing a problem.
2. Open **Today** to see the oldest due questions first. A problem solved today is due tomorrow. To enter a previous solve, use the earlier date when adding it.
3. Choose **Review**, try the problem, then reveal notes. **Again** resets the interval to one day, **Hard** repeats the current interval, and **Got it** advances to the next step in 1, 3, 7, 14, 30 and 60 days. The app measures each interval from the actual review date.
4. Expand **Completed today** to undo a rating until local midnight. Use **Library** to filter by source, pattern or difficulty, inspect history, edit notes and archive problems.

Green means you reviewed everything on the day's schedule. All ratings count. Blue means today is still open. At local midnight an unfinished day becomes coral. An intentional skip stays yellow. Days with nothing due are gray. Catching up preserves missed days. Archiving an outstanding question removes it from the queue but leaves today's obligation in place. Restore it from the archive to complete it today.

![Today with a year of simulated reviews](docs/consistency-example.png)

## Taking a day off and catching up

**Today** lists every active due problem, oldest first, with no daily limit. **Reviewed today** shows your progress through the full workload. If you finish 5 of 12 reviews, all 7 remaining problems stay visible. Undoing a rating updates the count and bar. Redistributing overdue work reduces the total for today. Skipping preserves the fraction you finished.

![Five of twelve problems reviewed, with all seven remaining problems visible](docs/review-progress.png)

- **Skip today** moves all remaining active reviews, including overdue problems. Completed reviews stay recorded. The calendar shows a yellow square and counts this day separately from consistent and missed days.
- **Redistribute backlog** appears when you have overdue problems. It moves only those problems. Reviews first due today stay in the queue. Finishing the remaining schedule can earn green. Moving all your work without doing any reviews leaves a gray rest day. Previous missed days stay missed.

Choose **Tomorrow**, **Next 3 days** (default) or **Next 7 days**. The preview balances the total number of reviews each day, including what is already scheduled. The oldest problems get the earliest slots. Expand **View moved problems** to check the old and new dates before confirming.

![Preview of four overdue problems spread across three days](docs/backlog-preview.png)

Moving a review keeps its interval and records no rating. The next interval starts when you actually review it. Choose **Undo** in Today while every problem in that batch still has its assigned date. After midnight, expand **Previous schedule changes you can undo**. Undo restores the dates and preserves closed calendar squares. In **Library**, open a problem's **Schedule changes** to see its date history.

![The yellow skipped day and Undo control](docs/skipped-day.png)

## Autofill and solution notes

Paste into **Problem link**. A local catalog fills in the title, platform and any available difficulty. You can change any suggestion, remove a suggested difficulty or leave tags blank. Replacing a link refreshes automated suggestions while preserving your manual edits. The app reads only the URL you enter and never sends it to a metadata service.

The included snapshot uses [LeetCode problem metadata](https://github.com/juyingnan/leetcode_problems) for free questions, the [CSES problem set](https://cses.fi/problemset/) and the [Codeforces problem list](https://codeforces.com/apiHelp/methods#problemset.problems). The catalog includes LeetCode difficulty labels and available Codeforces ratings. You choose difficulty for CSES. For other sites or missing entries, review the proposed title or ID and source derived from the URL.

![Adding a problem from a link](docs/autofill.png)

Open **Approach, complexity and other notes** to record your steps, time and space complexity, clues for recognizing the pattern, mistakes, or a prompt. Only the prompt appears before **Reveal notes**. Older problems with no key insight remain reviewable. Add an insight next time you edit them.

## Sketches

Open **Sketches** in the sidebar and choose **New sketch**. Give it an optional name and draw. **Save sketch** keeps it on its own. **Save & attach** saves it first, then lets you choose existing problems or start a new one. You can close that step and attach the drawing later.

Search the gallery by sketch name or linked problem title. Choose **Attach** or **Manage links**, check the problems that should use the sketch and choose **Save links**. Uncheck a problem to detach it. The drawing stays in Sketches even after you detach it from the last problem. You can delete an unattached sketch after confirmation.

**Edit** updates every linked problem. For a variation, choose **Make a copy** in the editor. From a problem, the copy takes the original's place only in that problem when you save it. From the gallery, a copy starts unattached. The original stays available.

Version 1.5 moves existing sketches and annotated images into the gallery on first open, preserving the order of each problem’s notes. Before moving drawings, it saves the previous SQLite file in the adjacent `Backups` folder. Use version 1.5 or later to see shared sketches and include them in backups.

![Gallery showing a tree shared by two problems](docs/sketches.png)

## Key insight editor

Write the main idea in the first text area. A written explanation is required even when you add a diagram or code. Use the toolbar beneath it to add as many blocks as you need.

- **Code block** or **Ctrl+Shift+K** inside the editor inserts a code block. Choose a language, paste or type the code, then choose **Preview** for syntax highlighting. **Edit** returns to the source. The review screen includes a **Copy** action.
- **Draw new** opens a drawing surface with a pen, lines, arrows, shapes, labels, colors and an eraser. Use **Ctrl+Z** to undo and **Ctrl+Y** to redo. Choose **Insert sketch** to return to the form. Saving the problem also saves the drawing in **Sketches**.
- **Saved sketches** lets you select an existing sketch from the gallery. Each problem can use the same sketch once. Changes made in the problem form, including shared edits, take effect when you save the problem.
- **Image** opens a file picker. You can also drag an image into the editor or click inside the written insight and press **Ctrl+V** to paste a screenshot. Select **Annotate** to draw over it. The app stores a still PNG locally, scaling the longest side to at most 2,560 pixels.
- **Text** adds a follow-up explanation between blocks. Move blocks with the arrows or remove them with the trash button. Undo is available for the most recent removal.

Choose **Save problem** or **Save changes** to keep your work. During review, the blocks become visible after **Reveal notes**. Click an image to enlarge it.

![Sketch and code in an example insight](docs/insight-code.png)

## Reusable tags

Choose **Tags** in the sidebar. Use **New tag** under **Patterns** for techniques such as Binary search, or under **Difficulty** for levels such as Medium or 1200. Tags are optional. Each problem can have several patterns and one difficulty.

In **Add problem** or **Edit problem**, type to find a tag. Select a result or choose **Create** and save the problem to keep a new tag. Use the arrow keys and Enter to choose a result. The small × removes a selection from that problem only.

On the Tags page, click the problem count to see every problem using a tag, including archived ones. The pencil renames a tag everywhere. Deleting a tag requires confirmation and removes it from all problems while keeping their notes, reviews and schedules intact.

![Pattern and difficulty tags in a sample library](docs/tags-example.png)

### Hide tags during practice

On **Today** or **Library**, open **Tag visibility** and switch **Show difficulty** or **Show patterns** off independently. These settings affect library rows, problem details and revealed review notes. Both types stay hidden before you reveal notes. You can always manage tags, filter by them, and edit their assignments.

Visibility preferences stay on this computer across restarts and workbook restores. Hiding a tag leaves the underlying data in your Excel backup.

![Library with patterns hidden and difficulty visible](docs/tag-visibility.png)

## Data and backups

**Database location** reveals `%APPDATA%\MemoPatterns\MemoPatterns.sqlite` on Windows or `~/Library/Application Support/MemoPatterns/MemoPatterns.sqlite` on macOS. Use **Export Excel** for a portable backup with Problems, Reviews, Activity and Tags tabs. Keep the IDs, headings, date cells and schedule history intact. The workbook contains your notes and links. Store it somewhere private.

Excel backups include unused tags too. Restoring a two- or three-tab backup rebuilds tags from its problem rows. The app accepts versions 1 through 7. Use the updated app to export and restore all fields.

After a skip or redistribution, version 7 includes **Reschedules** with previous and assigned dates, batch IDs, action types, windows and any later undo dates. **Activity** gains **Moved** and **Skipped day**. Its newly due and carried-over columns retain the original workload. Keep the schedule records intact so restore can verify every due date.

Versions 6 and 7 store each drawing once in **Sketches**, including unattached drawings, when a gallery is present. The **Insights** tab keeps the order of blocks, shared sketch links, code, text and images. Keep the hidden columns in both tabs intact. They contain the original strokes, image data and link IDs. Changing a preview picture in Excel leaves that source data unchanged. Libraries without schedule changes use version 6 for sketches, version 5 for other blocks or version 4 for plain notes. Restoring older inline drawings adds them to the gallery.

**Restore from Excel** validates the workbook and previews the number of records. Confirming replaces the library and first saves the previous database in the adjacent `Backups` folder. To recover that copy, close the app, keep a copy of the current database, then copy your chosen backup to the data folder as `MemoPatterns.sqlite`. The older two-tab example in `outputs` contains fictional data and starts daily tracking at its export date.

## Development

Use Windows x64 or macOS and Node.js 24. From the project folder run `npm ci`, then `npm start`. If Electron has not downloaded its runtime, run `node node_modules/electron/install.js`. Run `node scripts/assets.cjs` to regenerate the bundled logo, Lucide icons and Prism syntax highlighter.

- `npm test` checks schedules, skipping, redistribution, undo across midnight, SQLite persistence, tag migration, theme and visibility preferences, restore validation and workbook round trips.
- `npm run smoke` runs Electron against a separate database in `.qa` and captures screenshots.
- `npm run smoke:insights` draws, shares, copies and detaches sketches, simulates image paste, checks code highlighting and restores a rich workbook in a test profile. Add `-- --packaged --versioned` for the side-by-side build.
- `npm run release` builds the installer for the host OS under `dist/release/<version>/`. The first build downloads packaging tools. The Mac target is arm64 only.
- To build both installers, choose **Actions → Desktop installers → Run workflow** on GitHub. Each job runs the tests, builds the installer, installs or mounts it and runs both desktop checks using the packaged app. The two workflow artifacts are available for seven days. The workflow does not publish a GitHub Release.
- On Windows, `npm run package` creates the portable application folder and ZIP in `dist`. Close any running copy from that folder before rebuilding.
- `npm run package -- --versioned` puts the app under its version number and updates the ZIP. Test this build with `npm run smoke -- --packaged --versioned`.
- `node scripts/catalog.cjs` refreshes the bundled problem index from the public lists. This optional build step requires internet access. Normal builds and use of the app work offline.
- `npm run smoke -- --packaged` runs the same UI checks from the packaged application archive.

The local SQLite database and native file dialogs live in the Electron main process. The sandboxed UI uses a preload bridge. App data is independent of the extracted application folder.
