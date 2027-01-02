# Google Calendar – Todoist complete task sync

## What it does

- **Completes Todoist tasks from Google Calendar.** Right-click an event in the calendar that Todoist syncs to, pick the **Graphite** colour, and its task is completed in Todoist. For a recurring event, choose **This event** if asked.
- **Keeps completed tasks in their own calendar.** Each completed task gets a ✓ event in a separate **Todoist - Completed tasks** calendar, whether it was completed in Google Calendar or in Todoist.

It is a Google Apps Script: it runs for free in your own Google account, with nothing to install or host.

## How it works

The script runs when the Todoist calendar changes, usually within a minute, and every 5 minutes in case the change came before Todoist logged the completion.

1. It looks for Graphite events and finds each task through the Todoist link in the event description.
2. It resets the colour, so that the same request cannot complete a recurring task twice, and completes the task through the Todoist API.
3. It moves completed non-recurring tasks, which Todoist has marked with a ✔, and changes the mark to ✓.
4. It reads Todoist's activity log for recurring tasks completed since it was set up.
5. For each one, it adds a ✓ event to **Todoist - Completed tasks** and deletes that day from the series in the Todoist calendar, unless the task is due on it again.

Recurring tasks get a separate ✓ event because Todoist does not mark them, and overwrites single occurrences whenever the task is edited. It does not bring back deleted ones.

| Task | ✓ |
|---|---|
| Not recurring | On the day it was due |
| Recurring, coloured Graphite | On the day that was coloured, or the day it was completed if the task is due on the coloured day again |
| Recurring, completed in Todoist on time or early | On the day it was due, or the day it was completed for repeats that count from completion, such as `every!` |
| Recurring, completed in Todoist when overdue | On the day it was completed, or the day it was due if the task has no event on that day (such as `every Monday` completed on a Wednesday) |

Good to know:

- Colouring a later occurrence while an earlier one is still due only resets the colour.
- Undoing a completion in Todoist does not remove the ✓ event or move it back.
- Tasks completed before the script was set up are not moved or recorded.
- If the script was stopped for more than two days, completions from before that are not recorded.

## How to set it up

You need Todoist's Google Calendar integration with task sync turned on, which creates a calendar named `Todoist`.

1. **Create the project.** Open [script.google.com](https://script.google.com) with the Google account that has the Todoist calendar, click **New project**, and replace the code with [Code.gs](Code.gs). Next to **Files**, click **+ > Script**, name it `Setup` and replace its contents with [Setup.gs](Setup.gs). Save.
2. **Add the calendar service.** Next to **Services**, click **+**, select **Google Calendar API**, keep the name `Calendar` and click **Add**.
3. **Add your Todoist token.** Copy the API token from Todoist's **Settings > Integrations > Developer**. In Apps Script, open **Project Settings > Script Properties** and add it as `TODOIST_TOKEN`. Never put it in the code.
4. **Run `setup`.** Back in the editor, open `Setup.gs`, select `setup`, click **Run** and approve the permissions. This also creates the **Todoist - Completed tasks** calendar. If Google warns that the app is not verified, continue through **Advanced**.
5. **Try it.** Create a test task with a time in Todoist, wait for its event to appear, and colour it Graphite. Then complete a one-off and a recurring task in Todoist. Within about 5 minutes, both should have a ✓ event in the new calendar.

If **Todoist - Completed tasks** does not show on your phone, turn it on in the Google Calendar app's settings.

To use another colour, change `DONE_COLOR` in `Code.gs` to its Google Calendar colour ID. To rename the **Todoist - Completed tasks** calendar, rename it in Google Calendar and change `DONE_CALENDAR` in `Code.gs` to match.

### Troubleshooting

| Message | Fix |
|---|---|
| `Calendar is not defined` | Repeat step 2 |
| `Add TODOIST_TOKEN under Project Settings` | Repeat step 3 and check the property name |
| `No calendar named "Todoist" was found` | Check that you use the right Google account and that task sync is on |
| `No calendar named "Todoist - Completed tasks" was found` | Run `setup`. If you renamed the calendar, change `DONE_CALENDAR` to match instead |
