# MemoPatterns

A simple desktop app for reviewing coding problems from any platform, book, class or study group. Open it to see what to practice today. Keep all progress in one local SQLite database and use an Excel workbook to back it up or move it to another computer.

## Decisions

- Open directly to **Today**. Show every overdue problem and every problem due today in one list, oldest due date first. There is no daily limit. Show completed reviews as a count and progress bar against the day's workload. Adjust the total when redistributing backlog and keep the fraction completed when explicitly skipping the day.
- Show a GitHub-style consistency calendar on Today. A green square means every problem due that day was reviewed, including any backlog.
- Accept any source. LeetCode, CSES, Codeforces, AtCoder and personal collections all use the same review rules. Adding a new source requires no app update.
- Keep the library, notes, review history and schedule in `MemoPatterns.sqlite`. The app works offline. Opening the original question in a browser requires a connection.
- Export and restore all progress, including consistency history, through a single `.xlsx` file.

## A typical session

**Today** shows the number overdue, the number due today and the number completed today. Each row shows the title, source, original due date, how late it is and a **Review** action. Offer **Open problem** when a link is available. Keep patterns, hints and previous results hidden until **Reveal notes**. If the list is empty, show the next scheduled date or prompt the user to add their first problem.

**Review** happens in the same window. Try explaining the approach and its complexity, or re-solve on the original site. Reveal notes, record an optional observation and choose a rating. Show the resulting date on each rating button. Saving removes that row from Today. Allow undo for an accidental rating. Opening a link, skipping a question or closing the app leaves it due.

**Library** holds all saved questions. Search by title, filter by source, pattern or difficulty, and inspect past reviews. Archive a question to remove it from Today while keeping its history. Restoring it brings back its saved due date.

**Sketches** holds drawings independently of problems. Save a sketch on its own, attach it immediately or later to one or more problems, or choose a saved sketch from the problem form. Drawing inside a problem adds the sketch to this collection when the problem is saved. Edits propagate to linked problems unless you choose **Make a copy**. Detaching keeps the sketch and leaves the review schedule unchanged.

**Tags** keeps separate lists for patterns and difficulty. Create tags in advance or while adding or editing a problem. Choose any number of patterns and up to one difficulty. Each tag shows its usage count across the library. Rename a tag to update its assignments, or confirm deletion to remove the tag while retaining the problems and their history. Match tag names within each category regardless of case or extra spaces.

**Tag visibility** on Today and Library independently controls the pattern and difficulty labels in library rows, problem details and revealed review notes. Store these preferences locally across restarts. Keep all tags available for editing, filtering and backup regardless of visibility.

**Settings** opens from the sidebar or with **Ctrl+,**. Show theme previews only in **Appearance**. Apply Midnight, Classic or Tiger Aqua immediately. Preserve the existing local choice during upgrades and restores, and use Midnight by default for new installations.

**Add problem** is available from any page. Enter a title and source, with the first solved date defaulting to today. Pasting an optional link suggests a title and source, plus an available difficulty from the offline catalog. Preserve manual edits and accept arbitrary sources. Require a nonblank key insight on both add and edit. Pattern tags, approach, complexity, pattern recognition, mistakes and the prompt are optional. Keep solution notes hidden until reveal.

**Duplicate handling.** Match known link variants by platform and problem key where available, such as a LeetCode slug or CSES task number. For any other site, preserve the link including query parameters that may identify the problem. For matching links or matching source and title, offer to open the existing question. Allow distinct questions with the same title. Keep a permanent app ID independent of the title, source or URL.

A **File** menu offers **Export Excel**, **Restore from Excel** and **Show database location**. No separate dashboard or account is needed.

## Spaced repetition and missed days

Proposed intervals are **1, 3, 7, 14, 30 and 60 calendar days**. Start at one day after the first solve. Each question has one current interval and one next due date.

| Rating | What happened | Next interval |
| --- | --- | --- |
| Again | I needed the solution or couldn't explain the approach | Reset to 1 day |
| Hard | I needed a hint or missed an important detail | Keep the current interval |
| Got it | I could explain or solve it independently | Move up one step, up to 60 days |

**Recalibration happens when you review a problem.** Add the new interval to the actual review date. Keep the previous due date in the review history. Time away never changes a rating, creates missed attempts or pushes unrelated problems forward.

- If 12 are overdue and 3 are due today, display all 15. After completing 4, the other 11 stay in the queue. Each appears once, even after a long break.
- In the example workbook, Two Sum was due on December 24 at a 3-day interval. Reviewing it on December 27 with **Got it** advances it to 7 days. It returns January 3.
- Refresh Today on launch, when the app regains focus, at local midnight and after a save, undo or restore. Include active problems with a due date on or before the local date. Break ties by title, then ID.

## Optional rescheduling

- **Skip today** moves all unfinished active problems due through today. **Redistribute backlog** moves active overdue problems only. Neither changes ratings, existing intervals or completed reviews.
- Preview tomorrow, the next three days by default, or the next seven. Start with active problems already scheduled on each day. Assign one slot at a time to the lightest day, breaking ties by earliest date. Fill those slots in date order with the oldest due problems first.
- Check the preview at confirmation, write one batch atomically, and allow undo while every affected problem still has its assigned date. Same-day undo cancels the change. Later undo preserves closed days, restores the old due dates and records the reversal.
- Keep original daily counts. Subtract moved reviews from the remaining target. Clearing a backlog solely by moving it earns no green square. Backlog redistribution leaves old missed days unchanged.

## Consistency calendar

Show the last 365 days below the Today queue, with one column per week, seven weekday rows and month labels. Show **consistent days** and **missed days** above the grid. Count each date once. Hover, focus or select a square to see the date, how many reviews were carried over, how many were newly due, how many were completed and how many remained.

| Square | Rule | Counts toward |
| --- | --- | --- |
| Green | At least one problem was due and every due problem was reviewed. Darker greens show more completed reviews. | Consistent days |
| Coral | The day ended with at least one due problem unfinished, even if some were reviewed. | Missed days |
| Yellow | Skip today moved unfinished reviews. Keep any grades already recorded. | Skipped days |
| Gray | No reviews were due, including carryover. | Neither |
| Blue | Today still has reviews left. | Neither until the queue is cleared or the day ends |
| Blank | Before tracking began or in the future. | Neither |

**What counts as finished.** Record one grade per due question. Again, Hard and Got it all count as a completed review. Opening, skipping or archiving a due problem and adding a new solve do not count as reviews. An undo removes that review from the day's total. Count each distinct problem once, including overdue questions. If a problem becomes active and due during the day, include it in that day's workload.

**Example.** On Monday there are 12 overdue questions and 3 newly due. Reviewing 14 of 15 leaves Monday blue until local midnight, then coral. On Tuesday the remaining problem appears once alongside any newly due questions. Finishing all of them turns Tuesday green. Monday stays missed. If Wednesday has nothing due, its gray square leaves both totals unchanged.

**Preserving history.** Start tracking when the first problem is added. Store today's due problem IDs and the counts of new and overdue questions in SQLite. Use the actual review dates for completion. Freeze each day's counts at the local date change. When the app reopens after time away, fill in each skipped date from the saved schedule before accepting new reviews. Carry unfinished active problems forward without creating extra review records. Later edits, archival or catching up cannot change closed days.

## Excel layout proposal

The [sample workbook](outputs/01a2c438-a4cb-7c92-af1d-6c4e6b8c5480/MemoPatterns-example.xlsx) illustrates the first two tabs. Format 2 adds Activity to preserve consistency history even on dates when there were no attempts. Format 3 adds Tags to preserve the full list, including unused tags. The desktop app calculates the schedule and writes the results as values.

| Tab | Row represents | Proposed columns |
| --- | --- | --- |
| Problems | One saved question, including archived ones | Problem ID, Title, Source, Next due, Interval (days), First solved, Status, Difficulty, Patterns, Key insight, Mistake, URL, Prompt or reference, Approach, Time and space complexity, Pattern recognition |
| Reviews | One completed attempt | Review ID, Problem ID, Due date, Reviewed, Rating, New interval (days), Next due, Review note |
| Activity | One tracked local date, including days with no reviews | Date, Newly due, Carried over, Completed, Open day problem IDs, Moved and Skipped day in version 7 |
| Reschedules | One problem moved in a batch | Batch ID, Action date, Action, Window (days), Problem ID, Previous due, Moved to, Undone on |
| Tags | One reusable tag | Type, Tag name |
| Insights | One ordered block beneath the required written insight, when present | Problem ID, Title, Position, Type, Language, Content and hidden source data for images or a Sketch ID |
| Sketches | One reusable drawing, including unattached ones | Sketch ID, Title, Last edited (UTC), Attached to, Links, Preview and hidden drawing data |

- Use stable text IDs so sorting the rows keeps every review attached to its problem. Use actual Excel dates displayed as YYYY-MM-DD. Store dates as local calendar dates in SQLite.
- The Problems tab records the export date and format version. Version 7 adds Reschedules and its count in Problems I5. Version 6 adds Sketches and its count in Problems H5. Versions 5 and up include Insights and record its block count in Problems G5. A library without blocks, sketches or moves uses version 4. The main written insight remains required on add and edit. Restore historic rows with blank notes intact, including missing insights. Show a saved prompt during review even when hints are hidden. Load images, editable drawing data and code only on demand.
- Derive square colors and totals from Activity. Preserve the IDs of the open day's workload to avoid duplicates after a same-day restore. Leave that field empty on closed days. When importing an older file with no Activity tab, mark dates with insufficient evidence as untracked. Never guess missed days.
- In Reviews, **Due date** is the original scheduled date, **Reviewed** is the actual attempt date and **Next due** is the date assigned by that attempt. For a question with no reviews, use the first solved date plus one day. Compute totals and last review dates from history.
- The sample uses fictional progress. On December 29, 2026, Today would list Missing Number first and Valid Parentheses second. Two Sum and Watermelon are scheduled for January. Repetitions is archived. A study group question has a prompt and no link.

## Saving and restoring

Save a review, its problem's new schedule and the day's completion count together in one SQLite transaction. Export all tabs from the same snapshot. A new installation can restore the workbook without the original database.

1. Validate the workbook version, headers, IDs, links, dates, ratings and references. Match columns by name. Replay moves, reversals and reviews from the first solve to verify the final schedule. Report invalid rows by tab, row and field before changing any data.
2. Show the export date, problem count, review count and how many existing records would be replaced. Restore is a full replacement in the first version. Require confirmation and automatically back up the current database before replacing any data.
3. Restore in one transaction, preserving IDs, due dates, notes, archived status, all attempts and daily counts. On failure, leave existing progress intact. Rebuild Today from the restored due dates and fill in any dates elapsed since the backup.

## Build and test in order

1. **Local library.** Save problems from LeetCode, CSES, a site the app has never seen and a study group with no URL. Verify duplicate detection, source filtering and persistence after closing and reopening the desktop app.
2. **Today and review.** Test the three ratings, undo, the 60-day cap, a late review across a year boundary, local midnight, an empty queue and the 15-question backlog. Check that archived and future questions stay out.
3. **Consistency calendar.** Test 0 of 0, 0 of 5, 4 of 5 and 5 of 5. Check that today's first four reviews leave the day open, the fifth turns it green, and undo reopens it. Close the app for three days with one pending question. Verify three missed days, one pending question and unchanged past colors after catching up. Check leap day and the year boundary.
4. **Excel backup and restore.** Export a mixed library with multiline notes, a pending first review and an archived problem. Restore into an empty database and compare every field, the queue and the calendar on the same date. Restore twice to check for duplicates. Test cancel, an unknown problem ID, a conflicting date and a failed write. Verify the original database survives each failure.
