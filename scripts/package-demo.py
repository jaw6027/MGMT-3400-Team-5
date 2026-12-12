"""Package the self-contained browser demo for direct download from GitHub."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
html = root / "exports" / "CraftNDetail-demo.html"
if not html.is_file():
    raise SystemExit("Run npm run export:demo first.")

destination = root / "downloads" / "CraftNDetail-demo.zip"
destination.parent.mkdir(exist_ok=True)
instructions = """CraftNDetail one-click offline demo

1. Extract this ZIP to a folder on your computer.
2. Double-click CraftNDetail-demo.html in that folder to open it in a desktop browser.
3. Choose Customer sign in or Employee sign in. Use the demo logins on the
   screen or in this guide.

The finished demo runs without an installation, Node.js, npm, a terminal,
an internet connection, or a server.

Demo customer logins
Customers 1 through 5 have sample records. Customers 6 through 10 start with a profile only.
"""
instructions += "".join(f"  {number:>2}  customer{number}@example.com  customer@{number}\n" for number in range(1, 11))
instructions += """
The shared employee password is staffmgmt3400. Employees can select any of
the ten customers in Customer fitting. Use Sign out to switch accounts.

These are simulated classroom accounts. Use fictional information. To resume
your work, reopen the HTML from the same folder in the same browser profile.
Each browser and computer stores its own demo data. Download a new ZIP to get
an updated build.
"""
content = html.read_bytes()
with TemporaryDirectory(dir=destination.parent) as temporary:
    candidate = Path(temporary) / destination.name
    with ZipFile(candidate, "w") as archive:
        archive.writestr(ZipInfo(html.name), content, compress_type=ZIP_DEFLATED, compresslevel=9)
        archive.writestr(ZipInfo("START-HERE.txt"), instructions, compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(candidate) as archive:
        assert archive.testzip() is None, "ZIP verification failed"
        assert archive.read(html.name) == content
    candidate.replace(destination)
print(f"Created and verified {destination.relative_to(root)} ({destination.stat().st_size:,} bytes)")
