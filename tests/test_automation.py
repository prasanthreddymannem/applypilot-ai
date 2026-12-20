import pytest

from tools.check_wheels import verify
from tools.package_desktop import check_content


@pytest.mark.parametrize("data", [
    b'{"schema_version":1,"records":{"fake":[]}}',
    b'client_secret="fictional-value"',
    b"/home/example/resume.txt",
    b"C:\\Users\\example\\data",
    b"-----BEGIN PRIVATE KEY-----",
])
def test_reject_private_content_without_echoing(data):
    with pytest.raises(ValueError) as exc:
        check_content("README.md", data)
    assert data.decode() not in str(exc.value)


def test_reject_replaced_screenshot():
    with pytest.raises(ValueError):
        check_content("docs/images/fit.png", b"unreviewed")


def test_wheel_policy():
    source = {"url": "https://files.pythonhosted.org/a.whl",
              "archive_info": {"hashes": {"sha256": "a" * 64}}}
    item = {"metadata": {"name": "example"}, "download_info": source,
            "is_direct": False, "is_yanked": False}
    verify({"install": [item]})
    for bad in (dict(item, is_yanked=True), dict(item, is_direct=True),
                dict(item, download_info=dict(source, archive_info={})),
                dict(item, download_info=dict(source, url="https://example.org/a.whl"))):
        with pytest.raises(ValueError):
            verify({"install": [bad]})
