import argparse, csv, hashlib
from company_common import load, save

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--train',required=True); p.add_argument('--review',required=True); p.add_argument('--output',required=True)
    a=p.parse_args(); data=load(a.train)
    with open(a.review,encoding='utf-8-sig',newline='') as f: rows=list(csv.DictReader(f))
    keys={(r['sentence'],r['company'],int(r['start']),int(r['end'])) for r in rows if r['decision']=='REMOVE'}
    assert len(keys)==39
    removed=0
    for x in data:
        kept=[]
        for v in x['PII_set']:
            k=(x['sentence'],v['form'],v['begin'],v['end'])
            if v['label']=='OG_WORKPLACE' and k in keys:
                assert x['sentence'][v['begin']:v['end']]==v['form']
                assert x['labelling_seq'][v['begin']:v['end']]==['B-OG_WORKPLACE']+['I-OG_WORKPLACE']*(v['end']-v['begin']-1)
                x['labelling_seq'][v['begin']:v['end']]=['O']*(v['end']-v['begin']); removed+=1
            else: kept.append(v)
        x['PII_set']=kept
    assert removed==39, removed
    save(a.output,data); print('Removed:',removed)
if __name__=='__main__': main()
