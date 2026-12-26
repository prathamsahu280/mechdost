# python3 status.py <id>... : state of a Higgsfield request (never prints the key)
import os
import sys

ids = sys.argv[1:]
__file__ = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hf.py')
exec(open(__file__).read().split('\na=sys.argv')[0])
for i in ids:
    print(i, call('GET', f'{API}/requests/{i}/status')['status'])
