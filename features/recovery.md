# Recovery

«Требуют внимания» lists failed and skipped runs, missed one-time jobs and invalid configurations across projects. The details dialog shows the last attempt and scheduled time, with direct access to the result thread and a non-executing folder check. Moving a one-time job saves the new time and enables it. A failure to resume leaves the edited job paused and is reported.

For scheduled agent messages targeting an existing thread, the default is to check again after an hour when BB rejected the matching request because the folder or host was unavailable. The user can opt out or limit waiting to four or 24 hours. An older failure needs explicit activation in its details. Scripts, new threads and ambiguous failures require manual action. Review the thread first in case the agent already performed work.

A minute sweep checks due times while BB is running. It never schedules a second attempt past the next regular run. It waits for the thread to be available and checks the environment on its own host. After sleep it makes at most one catch-up attempt. Disabling the plugin suspends recovery but leaves original BB schedules intact.

Optional BB notifications use the configured push channels and include the job name and a link when available. They are off by default. The sweep observes the latest finished run, so intermediate results between sweeps can be missed.
