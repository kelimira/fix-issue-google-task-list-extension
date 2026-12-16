# Google Tasks Quick Access: User Guide

Google Tasks Quick Access puts your Google Tasks in a popup on the Chrome or Edge toolbar. You can see your open tasks, check them off, and add new ones without opening tasks.google.com.

This guide is for people who use the extension. To install it from source, see the setup section of the [README](../README.md).

![Signed-out view](../qa/screenshots/signin.png)

## What you need

- Chrome 116 or later, or a current Edge.
- The extension loaded in your browser (your administrator or the developer gives you the build).
- A Google account that has Google Tasks.

## Sign in

1. Click the **Google Tasks** icon in the toolbar.
2. Click **Sign in with Google**.
3. Choose your account and approve the access request. The request asks for access to your Google Tasks, and only that.

You can close the popup while the Google window is open. The sign-in finishes in the background. Reopen the popup and your tasks appear without a second sign-in.

If the button is disabled and you see **Setup needed**, the extension was built without a valid OAuth client ID. Ask the person who built it to follow the README's setup steps.

## View your tasks

After sign-in, the popup shows the open tasks of one list. Each task shows its title and, if it has one, its due date. The due date is the calendar day you set in Google Tasks. It does not shift because of your time zone.

The header shows how many tasks are open. Tasks appear in the same order as in Google Tasks.

![Task list](../qa/screenshots/tasks-list.png)

## Switch to another list

1. Click **Show filters** to open the filter bar.
2. Open the **List** dropdown and choose a list.

The popup remembers your choice the next time you open it. If the list you chose was deleted, the popup shows your first list instead and does not show an error.

## Complete or reopen a task

- To complete a task, tick its checkbox. The task disappears from the open list at once. If the change could not be saved, the task returns and an error message appears.
- To reopen a completed task, turn on **Show completed** (see below), then untick the task.

## Show completed tasks

1. Click **Show filters**.
2. Tick **Show completed**.

Completed tasks now appear with a line through their titles. Untick a task to reopen it. Untick **Show completed** to hide them again. A chip labelled **Completed shown** appears in the filter bar while this is on.

![Completed tasks shown](../qa/screenshots/tasks-completed-shown.png)

## Add a task

1. Click the **Add a task** box at the bottom of the popup.
2. Type a title. Titles can be up to 1024 characters. Leading and trailing spaces are removed.
3. Press **Enter** or click **Add**.

The new task appears in the list straight away. Its checkbox stays disabled for a moment until Google confirms it. Blank titles are not added. If the save fails, the task is removed and an error message appears.

![Task being added](../qa/screenshots/tasks-pending-add.png)

## Sign out

Click **Sign out** in the header. The extension revokes its access with Google, forgets your selected list and filter settings, and returns you to the sign-in view. To use the extension again, sign in again.

## When something goes wrong

| What you see | What it means | What to do |
|---|---|---|
| **Offline** pill with **Retry** | The popup cannot reach Google. | Check your connection, then click **Retry**. Changes are not queued. |
| **Error** with **Retry** | Google returned an error, or rate-limited the request. | Wait a minute, then click **Retry**. |
| "Your session expired. Sign in again." | Access was revoked or expired and the silent renewal failed. | Sign in again. |
| "Sign-in was cancelled." | You closed the Google window before approving. | Click **Sign in with Google** again. |
| "No task lists on this account" | Your Google account has no task lists. | Create a list in Google Tasks, then reopen the popup. |
| "Showing first 500" | The list has more than 500 tasks. Only the first 500 are shown. | Use Google Tasks on the web to see the rest. |
| A checkbox is greyed out | The task is being saved. | Wait a moment. The box enables once Google confirms it. |

## Privacy

- Your sign-in token is kept only in browser session memory. It is erased when you close the browser.
- Your selected list and the "Show completed" setting are stored on this device only.
- The extension talks only to Google's Tasks and sign-in servers.
