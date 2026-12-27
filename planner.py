"""104. Each date belongs to one calendar, even across a year boundary."""
from contextlib import closing
from datetime import date, timedelta
import os
from pathlib import Path
import re
import sqlite3

from flask import Blueprint, Flask, abort, jsonify, render_template, request

planner = Blueprint("planner", __name__, url_prefix="/104", template_folder="templates",
                    static_folder="assets")
database = Path(os.getenv("PLANNER_DATABASE", Path(os.getenv("WAID_DATABASE", "tasks.sqlite")).with_name("104.sqlite")))

schema = """
CREATE TABLE IF NOT EXISTS tags(
    owner TEXT, name TEXT, colour TEXT NOT NULL, PRIMARY KEY(owner, name));
CREATE TABLE IF NOT EXISTS plans(
    id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, day TEXT NOT NULL,
    title TEXT, description TEXT, start INTEGER, end INTEGER, tag TEXT);
CREATE INDEX IF NOT EXISTS calendar ON plans(owner, day);
CREATE TABLE IF NOT EXISTS invitations(
    sender TEXT, recipient TEXT, accepted INTEGER DEFAULT 0, PRIMARY KEY(sender,recipient));
"""


@planner.get("/")
@planner.get("/friends/")
def index():
    return render_template("104.html")


def field(value, limit, optional=False):
    if not isinstance(value, str) or len(value) > limit or (not optional and not value.strip()):
        abort(400)
    return value.strip()


def email(value):
    address = field(value, 254).lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", address):
        abort(400)
    return address


def identity(data):
    # Demo only. Replace this lookup with a verified provider identity for real accounts.
    return email(data.get("email"))


def connections(db, user):
    people = {"friends": [], "received": [], "sent": []}
    for sender, recipient, accepted in db.execute(
            "SELECT * FROM invitations WHERE sender=? OR recipient=?", (user, user)):
        outgoing = sender == user
        group = "sent" if outgoing else "received"
        people["friends" if accepted else group].append(recipient if outgoing else sender)
    return people


def next_free(start, mine, theirs):
    day = start
    while day.year <= 2200:
        if day.weekday() < 5:
            day += timedelta(days=5 - day.weekday())
        elif day.isoformat() not in mine and day.isoformat() not in theirs:
            return day.isoformat()
        else:
            day += timedelta(days=1)
    return None


DAY = 24 * 60


def busy_days(db, owner, start, stop=date.max):
    # Include yesterday so a Saturday booking can block a Sunday search.
    days = set()
    rows = db.execute("""SELECT day, max(end) FROM plans
                         WHERE owner=? AND day BETWEEN ? AND ? GROUP BY day""",
                      (owner, (start - timedelta(days=1)).isoformat(), stop.isoformat()))
    for day, end in rows:
        first = date.fromisoformat(day)
        if first >= start:
            days.add(day)
        if end > DAY and first < stop:
            days.add((first + timedelta(days=1)).isoformat())
    return days


def valid_plan_id(value):
    # SQLite row IDs are signed 64-bit integers. Our IDs start at 1.
    return type(value) is int and 0 < value < 2**63


def save_plan(db, user, data):
    day = field(data.get("day"), 10)
    try:
        when = date.fromisoformat(day)
    except ValueError:
        abort(400)
    if day != when.isoformat() or when.weekday() < 5:
        abort(400)

    start, end = data.get("start"), data.get("end")
    # Minutes from midnight on the start date. A Saturday can run through Sunday.
    limit = 2 * DAY if when.weekday() == 5 else DAY
    if type(start) != int or type(end) != int or not (0 <= start < DAY and start < end <= limit):
        abort(400, "Choose a later end time within the same weekend.")
    title = field(data.get("title"), 80)
    description = field(data.get("description", ""), 1500, True)
    tag = field(data.get("tag", ""), 24, True)
    if tag and not db.execute("SELECT 1 FROM tags WHERE owner=? AND name=?", (user, tag)).fetchone():
        abort(400, "Choose an existing tag.")
    plan_id = data.get("id")
    if plan_id is not None and not valid_plan_id(plan_id):
        abort(400)
    values = (day, start, end, title, description, tag, user)
    if plan_id is None:
        db.execute("INSERT INTO plans(day,start,end,title,description,tag,owner) VALUES(?,?,?,?,?,?,?)", values)
    else:
        changed = db.execute("""UPDATE plans SET day=?, start=?, end=?, title=?, description=?, tag=?
                                WHERE owner=? AND id=?""", (*values, plan_id))
        if not changed.rowcount:
            abort(404)


@planner.post("/api/<action>")
def api(action):
    if not request.is_json or request.headers.get("X-Planner") != "104":
        abort(403)
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400)
    user = identity(data)
    with closing(sqlite3.connect(database)) as db, db:
        db.row_factory = sqlite3.Row
        # Only the fixed schema is a script. Bind all request values with ? placeholders.
        db.executescript(schema)
        db.execute("BEGIN" if action in ("year", "friends") else "BEGIN IMMEDIATE")
        people = connections(db, user)
        if action == "friends":
            try:
                start = date.fromisoformat(field(data.get("today"), 10))
            except ValueError:
                abort(400)
            if not 1900 <= start.year <= 2200:
                abort(400)
            mine = busy_days(db, user, start)
            shared = {friend: next_free(start, mine, busy_days(db, friend, start))
                      for friend in people["friends"]}
            return jsonify(available=shared, **people)
        if action == "year":
            year = data.get("year")
            if type(year) != int or not 1900 <= year <= 2200:
                abort(400)
            other = email(data["other"]) if data.get("other") else None
            if other and other not in people["friends"]:
                abort(403, "Sharing has ended. Reopen your year.")
            calendars = {}
            for owner in [user, other] if other else [user]:
                tags = dict(db.execute("SELECT name,colour FROM tags WHERE owner=?", (owner,)))
                rows = db.execute("""SELECT id,day,start,end,title,description,tag FROM plans
                    WHERE owner=? AND day BETWEEN ? AND ? ORDER BY day,start""",
                    (owner, f"{year-1}-12-31", f"{year+1}-01-01"))
                calendars[owner] = dict(tags=tags, plans=[dict(row) for row in rows])
            # The group filter only needs dates, never the other friends' plans.
            group = data.get("group", [])
            if not isinstance(group, list) or not all(isinstance(f, str) for f in group):
                abort(400)
            first, last = date(year-1, 12, 31), date(year+1, 1, 1)
            busy = {friend: sorted(busy_days(db, friend, first, last))
                    for friend in set(group).intersection(people["friends"])}
            return jsonify(calendars=calendars, busy=busy, **people)

        if action == "save":
            save_plan(db, user, data)
        elif action == "delete":
            if not valid_plan_id(data.get("id")):
                abort(400)
            if not db.execute("DELETE FROM plans WHERE owner=? AND id=?", (user, data["id"])).rowcount:
                abort(404)
        elif action == "tag":
            name = field(data.get("name"), 24)
            colour = field(data.get("colour"), 7)
            if not re.fullmatch("#[a-fA-F0-9]{6}", colour):
                abort(400)
            db.execute("INSERT OR REPLACE INTO tags VALUES(?,?,?)", (user, name, colour))
        elif action in ("invite", "accept", "remove"):
            other = email(data.get("other"))
            if other == user:
                abort(400, "Choose someone else's email.")
            if action == "invite":
                if any(other in group for group in people.values()):
                    abort(409, "You're already connected or have a pending invitation.")
                db.execute("INSERT INTO invitations(sender,recipient) VALUES(?,?)", (user, other))
            elif action == "accept":
                if not db.execute("UPDATE invitations SET accepted=1 WHERE sender=? AND recipient=?",
                                  (other, user)).rowcount:
                    abort(404)
            else:
                db.execute("""DELETE FROM invitations WHERE (sender=? AND recipient=?)
                              OR (sender=? AND recipient=?)""", (user, other, other, user))
        else:
            abort(404)
    return "", 204


@planner.errorhandler(400)
@planner.errorhandler(403)
@planner.errorhandler(404)
@planner.errorhandler(409)
def error(problem):
    return jsonify(error=problem.description), problem.code


@planner.after_request
def private(response):
    response.headers["Cache-Control"] = "private, no-store"
    return response


if __name__ == "__main__":
    app = Flask(__name__)
    app.register_blueprint(planner)
    app.run()
