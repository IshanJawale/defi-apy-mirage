"""The holdout must refuse to run without a lock, or with a lock that was edited or no longer matches."""

import pytest

from picker import config, evaluate


@pytest.fixture()
def isolated_locks(tmp_path, monkeypatch):
    monkeypatch.setattr(evaluate, "LOCKS", tmp_path / "locks")
    return tmp_path / "locks"


def test_holdout_refuses_without_lock(cfg, synthetic_frozen, isolated_locks):
    with pytest.raises(SystemExit, match="no lock"):
        evaluate.holdout(cfg, "synthetic")


def test_holdout_refuses_edited_lock(cfg, synthetic_frozen, isolated_locks):
    isolated_locks.mkdir()
    (isolated_locks / "synthetic.lock.json").write_text('{"config_sha256": "x"}')
    (isolated_locks / "synthetic.lock.sha256").write_text("0" * 64 + "\n")
    with pytest.raises(SystemExit, match="does not match its recorded SHA-256"):
        evaluate.holdout(cfg, "synthetic")


def test_holdout_refuses_changed_config(cfg, synthetic_frozen, isolated_locks):
    isolated_locks.mkdir()
    path = isolated_locks / "synthetic.lock.json"
    path.write_text(config.stable_json({"config_sha256": "not-the-current-config", "data_manifest": {"files": {}}}))
    (isolated_locks / "synthetic.lock.sha256").write_text(config.sha256_file(path) + "\n")
    with pytest.raises(SystemExit, match="config/default.yaml changed"):
        evaluate.holdout(cfg, "synthetic")
