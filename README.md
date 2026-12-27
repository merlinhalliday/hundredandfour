# 104

A year of weekends on one screen. Open a Saturday or Sunday to plan the pair. Each hour uses one twelfth of a square. Bands stack from the bottom in time order, capped at twelve hours. The detailed agenda keeps every activity. Overlaps are rejected within a calendar.

Install requirements.txt, run `python planner.py` and visit http://127.0.0.1:5000/104/. Run `python -m unittest` for tests. To embed in another Flask app, register the planner blueprint and set PLANNER_DATABASE to a writable SQLite path. Dates are local calendar days and times are minutes since midnight.

The example runs in browser memory. The email picker is an unverified prototype. Anyone with an address can open that calendar or act as its owner. Use test aliases and fictional data. Invitations appear in People and require acceptance for mutual access. No email leaves the app. Replace identity() with verified server-side identity and explicitly link accounts before using real data.
