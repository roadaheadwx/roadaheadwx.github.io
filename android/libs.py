"""Gets the libraries for Android Auto, each checked against its sum in libs.txt: libs.py <folder> [debug]. Prints their paths"""
import hashlib, os, sys, urllib.request, zipfile
folder, debug = sys.argv[1], len(sys.argv) > 2; os.makedirs(folder, exist_ok=True)
for line in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "libs.txt")):
    group, name, version, kind, want, *only = line.split()
    if only and not debug: continue
    base = "https://dl.google.com/android/maven2/" if group.startswith("androidx.") else "https://repo1.maven.org/maven2/"; path = os.path.join(folder, f"{name}-{version}.{kind}")
    if not os.path.exists(path):
        data = urllib.request.urlopen(f"{base}{group.replace('.', '/')}/{name}/{version}/{name}-{version}.{kind}", timeout=60).read()
        if hashlib.sha256(data).hexdigest() != want: sys.exit(f"{name} is not the file it should be")
        with open(path, "wb") as f: f.write(data)
    if hashlib.sha256(open(path, "rb").read()).hexdigest() != want: sys.exit(f"{name} is not the file it should be")
    out = os.path.join(folder, "open", name)
    if not os.path.isdir(out):
        os.makedirs(out)
        if kind == "aar": zipfile.ZipFile(path).extractall(out)
        else: open(os.path.join(out, "classes.jar"), "wb").write(open(path, "rb").read())
    print(os.path.join(out, "").replace("\\", "/"))
