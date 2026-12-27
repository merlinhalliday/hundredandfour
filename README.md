# 104

A year of weekends on one screen. Each planned day fills one square. Bands show each activity's share of the total planned minutes. Only empty days stay grey. Friends lists every accepted connection with the next completely free Saturday or Sunday for both people, starting today in the viewer's local time. Select the date to compare the pair or open their year.

Install requirements.txt, run `python planner.py` and visit http://127.0.0.1:5000/104/. Run `python -m unittest` for tests. To embed in another Flask app, register the planner blueprint and set PLANNER_DATABASE to a writable SQLite path. Dates are local calendar days and times are minutes since midnight.

The example runs in browser memory. The email picker is an unverified prototype. Anyone with an address can open that calendar or act as its owner. Use test aliases and fictional data. Invitations appear in Friends and require acceptance for mutual access. No email leaves the app. Replace identity() with verified server-side identity and explicitly link accounts before using real data.
