import unittest
from merge import merge, key
from migrate import migrate
def evidence(code, likes=None, sentiment="positive", **extra):
    return {**dict(name="TEST",city="TESTCITY",source="https://www.threads.net/t/"+code,likes=likes,sentiment=sentiment,reviewed=True),**extra}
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

    def test_alias_first_canonical_confirmed(self):
        aliases={key("ALIAS","TESTCITY"):key("TEST","TESTCITY")}
        alias_first=[evidence("a",20,name="ALIAS"),evidence("b",20)]
        canonical_first=list(reversed(alias_first))
        for batch in (alias_first,canonical_first):
            rows,_,report=merge([],[],batch,[],aliases)
            self.assertEqual(len(rows),1)
            self.assertEqual(rows[0]["name"],"TEST")
            self.assertEqual(report["review"],[])
    def test_alias_only_still_reviewed(self):
        aliases={key("ALIAS","TESTCITY"):key("TEST","TESTCITY")}
        rows,_,report=merge([],[],[evidence("a",20,name="ALIAS"),evidence("b",20,name="ALIAS")],[],aliases)
        self.assertEqual(rows,[])
        self.assertEqual(report["review"][0]["reason"],"canonical name not confirmed")
    def test_new_verified_count_status_survives_migrate(self):
        rows,_,_=merge([],[],[evidence("a",20),evidence("b",20)],[])
        self.assertEqual(rows[0]["count_status"],"verified")
        migrated=migrate([dict(rows[0]),{"name":"OLD","city":"TESTCITY","mentions":3,"sources":[]}])
        self.assertEqual(migrated[0]["count_status"],"verified")
        self.assertEqual(migrated[1]["count_status"],"legacy_unverified")
if __name__=="__main__":unittest.main()
