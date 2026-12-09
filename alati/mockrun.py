import os
import sys, types
from unittest.mock import MagicMock
calls = {"ext": 0, "params": 0, "text": 0}
class V:
    def __init__(s,x=0,y=0,z=0): s.x,s.y,s.z=x,y,z
    def crossProduct(s,o): return V(s.y*o.z-s.z*o.y, s.z*o.x-s.x*o.z, s.x*o.y-s.y*o.x)
class Sketch(MagicMock):
    pass
def make_sketch(plane):
    sk = MagicMock()
    sk.xDirection = V(1,0,0); sk.yDirection = V(0,1,0) if plane=="xy" else V(0,0,1)
    if plane=="yz": sk.xDirection=V(0,1,0); sk.yDirection=V(0,0,1)
    sk.modelToSketchSpace = lambda p: p
    prof = MagicMock(); prof.profileLoops.count = 2
    sk.profiles.count = 2; sk.profiles.item = lambda i: prof
    return sk
core = types.ModuleType("adsk.core"); fusion = types.ModuleType("adsk.fusion")
class P3:
    @staticmethod
    def create(x,y,z): return (x,y,z)
core.Point3D = P3
core.ValueInput = MagicMock(); core.Matrix3D = MagicMock(); core.ObjectCollection = MagicMock()
core.HorizontalAlignments = MagicMock(); core.VerticalAlignments = MagicMock()
core.DocumentTypes = MagicMock()
fusion.ExtentDirections = types.SimpleNamespace(PositiveExtentDirection=1, NegativeExtentDirection=-1)
fusion.FeatureOperations = types.SimpleNamespace(NewBodyFeatureOperation="N", JoinFeatureOperation="J", CutFeatureOperation="C", IntersectFeatureOperation="I")
fusion.DistanceExtentDefinition = MagicMock(); fusion.TextStyles = MagicMock()
fusion.DesignTypes = types.SimpleNamespace(ParametricDesignType="P", DirectDesignType="D")
def mkcomp():
    comp = MagicMock()
    comp.xYConstructionPlane.geometry.normal = V(0,0,1); comp.xYConstructionPlane._k="xy"
    comp.yZConstructionPlane.geometry.normal = V(1,0,0); comp.yZConstructionPlane._k="yz"
    def add_plane(inp): pl = MagicMock(); pl._k = inp._k; return pl
    def create_input():
        i = MagicMock()
        def so(base, v): i._k = base._k
        i.setByOffset = so; return i
    comp.constructionPlanes.createInput = create_input
    comp.constructionPlanes.add = add_plane
    comp.sketches.add = lambda pl: make_sketch(getattr(pl, "_k", "xy"))
    def ext_add(inp): calls["ext"] += 1; return MagicMock()
    comp.features.extrudeFeatures.add = ext_add
    def add_new(m):
        occ = MagicMock(); occ.component = mkcomp(); return occ
    comp.occurrences.addNewComponent = add_new
    comp.occurrences.count = 0
    return comp
design = MagicMock(); design.designType = "P"; design.rootComponent = mkcomp()
store = {}
def up_add(n, v, u, c): calls["params"] += 1; p = MagicMock(); p.value = 1.0; store[n]=p; return p
design.userParameters.itemByName = lambda n: store.get(n)
design.userParameters.add = up_add
app = MagicMock(); app.activeProduct = design
msgs = []
app.userInterface.messageBox = lambda *a: msgs.append(a[0])
core.Application = types.SimpleNamespace(get=lambda: app)
fusion.Design = types.SimpleNamespace(cast=lambda x: x)
adsk = types.ModuleType("adsk"); adsk.core = core; adsk.fusion = fusion
sys.modules["adsk"] = adsk; sys.modules["adsk.core"] = core; sys.modules["adsk.fusion"] = fusion
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fusion", "ESP32Kutija"))
import importlib, ESP32Kutija as K
# vrati prave zadane vrijednosti umjesto 1.0
def up_add2(n, v, u, c):
    calls["params"] += 1; p = MagicMock()
    import math
    val = None
    for (nm, dv, uu, cc) in K.COMMON: 
        if nm == n: val=(dv,uu)
    for pr in K.PROFILES:
        for (nm, dv, uu, cc) in pr["params"]:
            if pr["key"]+"_"+nm == n: val=(dv,uu)
    if val is None:
        p.value = 0; p.expression = "'X1'"; p.textValue = "X1"; store[n]=p; return p
    dv, uu = val
    p.value = dv/10 if uu=="mm" else (math.radians(dv) if uu=="deg" else dv)
    store[n]=p; return p
design.userParameters.add = up_add2
K.run(None)
print("extrudes:", calls["ext"], "params:", calls["params"])
print(msgs[0][:900])
