import unittest
from merge import merge
def evidence(code, likes=None, sentiment="positive", **extra):
    return dict(name="TEST",city="TESTCITY",source="https://www.threads.net/t/"+code,likes=likes,sentiment=sentiment,reviewed=True,**extra)
class MergeTest(unittest.TestCase):
    def test_threshold(self):
        self.assertEqual(merge([],[],[evidence("a",9)],[])[0],[])
        self.assertEqual(len(merge([],[],[evidence("a",10)],[])[0]),1)
    def test_idempotent(self):
        batch=[evidence("a"),evidence("b")]
        rows,ledger,_=merge([],[],batch,[])
        again,_,_=merge(rows,ledger,batch,[])
        self.assertEqual(rows,again)
        self.assertEqual(rows[0]["mentions"],2)
    def test_negative_and_blacklist(self):
        self.assertEqual(merge([],[],[evidence("a",20),evidence("b",20,"negative")],[])[0],[])
        self.assertEqual(merge([],[],[evidence("a",20)],[dict(name="test",city="TESTCITY")])[0],[])
    def test_identity_removed(self):
        rows,ledger,_=merge([],[],[evidence("a",20,username="private")],[])
        self.assertNotIn("username",ledger[0]); self.assertNotIn("username",rows[0])
    def test_bad_source(self):
        v=evidence("a",20);v["source"]="https://www.threads.net/@name/post/a"
        with self.assertRaises(ValueError):merge([],[],[v],[])
if __name__=="__main__":unittest.main()
