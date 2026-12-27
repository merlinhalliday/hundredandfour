# 104

A year of weekends on one screen. Each planned day fills one square. Bands show each activity's share of the total planned minutes. Only empty days stay grey. Friends lists every accepted connection with the next completely free Saturday or Sunday for both people, starting today in the viewer's local time. Select the date to compare the pair or open their year.

Select Saturday to Sunday and tick All day for a whole weekend. Each plan is stored once. Both times are minutes since midnight on the start date, so Sunday at 01:00 on a Saturday booking is 1500. End times are exclusive. The colour calculation splits at midnight and counts each activity's full duration, including overlaps.

Friends filter highlights days with zero plans across your calendar and all selected friends. Only accepted connections contribute their busy dates. The filter also works with fictional friends in the example year.

Install requirements.txt, run `python planner.py` and visit http://127.0.0.1:5000/104/. Run `python -m unittest` for tests. To embed in another Flask app, register the planner blueprint and set PLANNER_DATABASE to a writable SQLite path.

The example runs in browser memory. The email picker is an unverified prototype. Anyone with an address can open that calendar or act as its owner. Use test aliases and fictional data. Invitations appear in Friends and require acceptance for mutual access. No email leaves the app. Replace identity() with verified server-side identity and explicitly link accounts before using real data.
