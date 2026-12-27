from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from flask import Flask
import planner

alice, bob = "a@example.org", "b@example.org"
swim = dict(day="2022-12-31", start=480, end=600, title="Swim")


class PlannerTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        db = patch.object(planner, "database", Path(temp.name)/"test.sqlite")
        db.start()
        self.addCleanup(db.stop)
        app = Flask(__name__)
        app.register_blueprint(planner.planner)
        self.client = app.test_client()

    def post(self, user, action, status=204, **args):
        r = self.client.post("/104/api/"+action, json=dict(email=user, **args),
                             headers={"X-Planner":"104"})
        self.assertEqual(r.status_code, status, r.data)
        return r.get_json(silent=True)

    def test_new_year(self):
        self.post(alice, "tag", name="Water", colour="#1485aa")
        self.post(alice, "save", **swim, tag="Water")
        for year in [2022, 2023]:
            result = self.post(alice, "year", 200, year=year)["calendars"][alice]
            self.assertEqual(result["plans"][0]["tag"], "Water")
        self.post(alice, "save", **dict(swim, start=510, end=530, title="Coffee"))
        self.post(alice, "save", **dict(swim, start=600, end=720))
        self.post(alice, "save", id=1, **dict(swim, title="Dive"))
        self.post(alice, "delete", id=1)
        self.assertEqual(len(self.post(alice, "year", 200, year=2022)["calendars"][alice]["plans"]), 2)

    def test_shared_weekend(self):
        carol = "c@example.org"
        for friend in (bob, carol):
            self.post(alice, "invite", other=friend)
            self.post(friend, "accept", other=alice)
        self.post(bob, "save", **dict(swim, start=0, end=2880))
        self.post(carol, "save", **dict(swim, end=1440))
        self.post("secret@example.org", "save", **swim)
        def filtered():
            return self.post(alice, "year", 200, year=2023, group=[bob, carol, "secret@example.org"])
        view = filtered()
        self.assertEqual(view["busy"], {bob:["2022-12-31", "2023-01-01"], carol:["2022-12-31"]})
        self.assertEqual(list(view["calendars"]), [alice])
        free = self.post(alice, "friends", 200, today="2023-01-01")["available"]
        self.assertEqual(free, {bob:"2023-01-07", carol:"2023-01-01"})
        self.post(bob, "save", id=1, **dict(swim, end=1440))
        self.assertEqual(filtered()["busy"][bob], ["2022-12-31"])
        self.post(bob, "remove", other=alice)
        self.assertNotIn(bob, filtered()["busy"])

    def test_invitations(self):
        self.post(alice, "save", **swim)
        self.post(alice, "invite", other=bob)
        self.post(alice, "accept", 404, other=bob)
        self.post(bob, "year", 403, other=alice, year=2022)
        self.post(bob, "accept", other=alice)
        result = self.post(bob, "year", 200, other=alice, year=2022)
        self.assertEqual(result["calendars"][alice]["plans"][0]["title"], "Swim")
        self.post(bob, "delete", 404, id=1)
        self.post(bob, "save", 404, id=1, **swim)
        self.post(alice, "remove", other=bob)
        self.post(bob, "year", 403, other=alice, year=2022)

    def test_free_days_are_per_friend_and_cross_years(self):
        carol = "c@example.org"
        for friend in (bob, carol):
            self.post(alice, "invite", other=friend)
        self.post(alice, "save", **dict(swim, end=485))
        self.post(bob, "save", **dict(swim, day="2023-01-01"))
        self.post(bob, "accept", other=alice)
        def free(day):
            return self.post(alice, "friends", 200, today=day)["available"]
        self.assertEqual(free("2022-12-30"), {bob:"2023-01-07"})
        self.post(carol, "accept", other=alice)
        self.assertEqual(free("2022-12-31"), {bob:"2023-01-07", carol:"2023-01-01"})
        self.assertEqual(free("2023-01-01")[carol], "2023-01-01")
        self.post(bob, "delete", id=2)
        self.assertEqual(free("2022-12-31")[bob], "2023-01-01")
        self.post(alice, "remove", other=bob)
        self.assertEqual(free("2022-12-31"), {carol:"2023-01-01"})

    def test_quoted_text_survives_edits_as_data(self):
        owner = "o'brien@example.org"
        tag = "Friends' plans"
        notes = "Query notes: SELECT 'Saturday'; -- review with Sam"
        self.post(owner, "tag", name=tag, colour="#3276ee")
        self.post(owner, "save", **swim, tag=tag)
        self.post(owner, "save", **dict(swim, title="Reading"))
        self.post(bob, "save", **swim)
        self.post(owner, "save", id=1, **dict(swim, title="O'Brien's swim", end=1500),
                  description=notes, tag=tag)
        calendar = self.post(owner, "year", 200, year=2022)["calendars"][owner]
        plans = {p["id"]:p for p in calendar["plans"]}
        self.assertEqual(set(plans), {1,2})
        self.assertEqual(plans[1]["title"], "O'Brien's swim")
        self.assertEqual(plans[1]["description"], notes)
        self.assertEqual(plans[1]["tag"], tag)
        self.assertEqual(plans[2]["title"], "Reading")
        self.post(owner, "invite", other=bob)
        self.post(bob, "accept", other=owner)
        self.post(owner, "delete", id=1)
        shared = self.post(bob, "year", 200, year=2022, other=owner)["calendars"]
        self.assertEqual([p["id"] for p in shared[owner]["plans"]], [2])
        self.assertEqual([p["title"] for p in shared[bob]["plans"]], ["Swim"])

    def test_invalid_ids_cannot_change_plans(self):
        self.post(alice, "save", **swim)
        for value in ["1'", "1", True, 2**63, -1, 0]:
            self.post(alice, "save", 400, id=value, **dict(swim, title="Changed"))
            self.post(alice, "delete", 400, id=value)
        result = self.post(alice, "year", 200, year=2022)
        self.assertEqual([p["title"] for p in result["calendars"][alice]["plans"]], ["Swim"])

    def test_validation(self):
        self.post("invalid", "year", 400, year=2022)
        self.post(alice, "save", 400, **dict(swim, day="2026-12-25"))
        self.post(alice, "save", 400, **dict(swim, end=10))
        self.post(alice, "save", 400, **dict(swim, end=2881))
        self.post(alice, "save", 400, **dict(swim, day="2023-01-01", end=1441))
        self.post(alice, "save", 400, **dict(swim, start=1440, end=1500))
        self.post(alice, "tag", 400, name="bad", colour="invalid")
        self.post(alice, "save", 400, **swim, tag="Missing")
        self.assertEqual(self.client.post("/104/api/save", json={}).status_code, 403)
