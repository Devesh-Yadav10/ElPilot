"""Run from the repository root with python -m unittest discover -s tests."""
from contextlib import redirect_stdout
from io import StringIO
import unittest
from scripts.contributor_issues import import_tasks, read_tasks


class ImportChecks(unittest.TestCase):
    def setUp(self):
        self.items = []
        self.tasks = read_tasks()

    def api(self, path, data=None):
        if path == "issues?state=all&per_page=100":
            return list(self.items)
        if path == "labels?per_page=100":
            return [{"name": "help wanted"}]
        self.assertEqual(path, "issues")
        self.assertEqual(data["labels"], ["help wanted"])
        item = {**data, "number": len(self.items)+1}
        self.items.append(item)
        return item

    def run_import(self, publish=False):
        with redirect_stdout(StringIO()):
            return import_tasks(self.tasks, publish=publish, api=self.api, delay=lambda _: None)[0]

    def test_preview_and_repeating(self):
        self.assertEqual(self.run_import(), 0)
        self.assertFalse(self.items)
        self.assertEqual(self.run_import(True), len(self.tasks))
        self.assertEqual(self.run_import(True), 0)
        self.assertEqual(len(self.items), len(self.tasks))

    def test_partial_rename_closed_and_pull_request(self):
        self.items.extend([
            {**self.tasks[0], "title": "Renamed", "state": "closed", "number": 1},
            {"title": self.tasks[1]["title"], "body": None, "number": 2},
            {**self.tasks[2], "pull_request": {}, "number": 3}
        ])
        self.assertEqual(self.run_import(True), len(self.tasks)-2)
        self.assertEqual(self.run_import(True), 0)

    def test_backlog_upgrade(self):
        tag = f"EP-{len(self.tasks) + 1:02}"
        self.tasks.append({
            "id": tag,
            "title": "Synthetic task added after the initial import",
            "labels": ["help wanted"],
            "body": ("- [ ] Preview the import\n- [ ] Create the issue\n"
                     f"- [ ] Repeat the import\n<!-- handestro-task {tag} -->"),
        })
        self.items = [
            {"number": 1, "title": "Renamed", "state": "closed",
             "body": f"<!-- elpilot-task {self.tasks[0]['id']} -->"},
            {"number": 2, "title": "Also renamed", "state": "open",
             "body": f"<!-- handestro-task {self.tasks[1]['id']} -->"},
            {**self.tasks[2], "number": 3, "pull_request": {}},
        ]
        existing = list(self.items)
        missing = self.tasks[2:]  # A matching pull request is not an issue.
        self.assertEqual(self.run_import(), 0)
        self.assertEqual(self.items, existing)
        self.assertEqual(self.run_import(True), len(missing))
        created = self.items[len(existing):]
        self.assertCountEqual(
            [(item["title"], item["body"].splitlines()[-1]) for item in created],
            [(task["title"], task["body"].splitlines()[-1]) for task in missing],
        )
        self.assertEqual(self.run_import(True), 0)
        self.assertEqual(self.items, existing + created)
