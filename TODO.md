# Dayflow outcomes

## Routine setup persists and controls scheduling
- Users can set Day Start Time, Day End Time, and Peak Energy Window.
- Toggleable daily habits such as Workout, Lunch Break, and Wind-down lock into the schedule.
- Settings and habit choices persist automatically in localStorage.

## Tasks and fixed events are easy to capture
- Users can add fixed events or meetings with a title, exact start time, and duration.
- Users can add flexible tasks with title, estimated duration, priority, and category: Deep Work, Admin, or Personal.
- Tasks and events can be completed, deleted, and edited.

## Auto-balance creates a realistic day
- Auto-Balance locks fixed events and habits first.
- High-priority Deep Work is placed in the Peak Energy Window when capacity allows.
- Remaining Admin and Personal tasks fill the gaps.
- Consecutive blocks receive 10-minute buffer breaks.
- Excess low-priority work moves to Deferred / Tomorrow instead of overbooking the day.

## Timeline supports live adjustment
- The interface shows a color-coded hourly timeline with a current-time indicator.
- Users can complete, delete, and manually adjust scheduled blocks.
- Re-balance Remaining Day reschedules incomplete work after the current time.

## Progress and export are built in
- A daily progress bar shows completion across scheduled work.
- Users can export or copy the schedule as clean Markdown or text.
- The app is responsive and stacks cleanly on mobile.
