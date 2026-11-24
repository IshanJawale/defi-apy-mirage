import json

import pytest

from picker import config, freeze, synth


@pytest.fixture(scope="session")
def cfg():
    return config.load()


@pytest.fixture(scope="session")
def synthetic_frozen(cfg):
    """Synthetic data in the real API format, frozen exactly like the real data."""
    d = config.data_dir(cfg, "synthetic")
    if not (d / "MANIFEST.json").exists():
        synth.generate(cfg, n_pools=300, seed=3)
        freeze.freeze(cfg, synthetic=True)
    manifest = json.loads((d / "MANIFEST.json").read_text())
    assert manifest["data_source"].startswith("SYNTHETIC")
    return d
