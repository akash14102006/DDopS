# DDopS commit workflow

* Automatically commit each completed change, even a small fix, unless the user asks to leave it uncommitted.
* Keep independent changes in separate commits. Include related tests with the change they verify.
* Review the diff, run relevant checks and stage only your own changes. Keep credentials, local data and unrelated edits out of commits.
* Use `TechStack Name - Short action`. Start the action with a verb and describe the result in plain language.

Examples

* `OpenTelemetry - Match logs to traces`
* `FastAPI - Reject oversized requests`
* `Docs - Link the jury walkthrough`
