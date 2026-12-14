"""Runs the periodic jobs: weather refresh, fertilizer reminders, decision engine for every field,
timeouts for unanswered pump commands, offline-device alerts.

    python manage.py run_scheduler          # every reading_interval_s (60 s) until Ctrl+C
    python manage.py run_scheduler --once   # one pass, then exit
"""
import time

from django.core.management.base import BaseCommand
from django.db import close_old_connections
from django.utils import timezone

from irrigation.services.config import get_setting
from irrigation.services.periodic import run_once


class Command(BaseCommand):
    help = "Run the irrigation system's periodic jobs."

    def add_arguments(self, parser):
        parser.add_argument("--once", action="store_true", help="Run one pass and exit.")
        parser.add_argument("--every", type=int, default=None, help="Seconds between passes (default: reading_interval_s).")

    def handle(self, *args, **opts):
        while True:
            close_old_connections()
            try:
                summary = run_once()
                self.stdout.write(f"{timezone.localtime():%Y-%m-%d %H:%M:%S}  {summary}")
            except Exception as exc:  # keep the loop alive; show the problem
                self.stderr.write(f"{timezone.localtime():%H:%M:%S}  error: {exc!r}")
            if opts["once"]:
                break
            time.sleep(opts["every"] or get_setting("reading_interval_s"))
