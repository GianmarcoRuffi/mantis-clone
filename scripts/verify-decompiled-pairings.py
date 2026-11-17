#!/usr/bin/env python3
"""Differential check against extracted C# Swiss methods; no database/exe access.

Windows UI and storage types are replaced with in-memory stubs. Random.Next is
fed the same recorded draws as the web function. C# pairing method bodies remain
unchanged. Coverage failures caused by legacy's failed-BYE flag or missing Drop filter are reported
separately and accepted only if the web result covers every active player once.
"""
import hashlib
import json
import os
from pathlib import Path
import random
import runpy
import subprocess

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / '.legacy-local/decompilation/pairing-check'
SOURCE = ROOT / '.legacy-local/decompilation/Mantis/Mantis'
member = runpy.run_path(str(ROOT / 'scripts/verify-decompiled-standings.py'))['member']


def main():
    signatures = ['public void ClearPairingInfo()', 'private PairingsList DoPair(int round, bool pods)',
                  'private PairingsList DoRecPairing(int matchcount, int pod, int round)',
                  'private bool PairRecurse(', 'public PairingsList DoStdPairing(',
                  'private PlayerClass AssignBye(', 'private PlayerClass PairingSwap(',
                  'private PlayerClass SimplePair(', 'public void PairingSort()']
    source = (SOURCE / 'PlayerList.cs').read_text()
    members = [member(source, signature) for signature in signatures]
    add = member((SOURCE / 'PairingsList.cs').read_text(), 'public bool AddMatchupSorted(')
    swap = member((SOURCE / 'Matchup.cs').read_text(), 'public void Swap(PlayerClass')
    compare = member((SOURCE / 'PlayerClass.cs').read_text(), 'public override int CompareName(')
    harness = r'''
using System.Collections;
using System.Text.Json;
using System.Globalization;
class ResourceManager { public ResourceManager(string s, object a) {} }
class Globalize { public Globalize(ResourceManager r) {} public string GetString(string s)=>s; }
class MantisMainForm {}
enum MessageBoxButtons { OK }
static class MessageBox { public static void Show(string a,string b,MessageBoxButtons c) {} }
enum SortOrderTypes { Pairing }
class State { public bool EnemyFactionOnly=false; public int PodGroupCount, CurrentPodGroup; public PlayerList players; }
class Pid { public bool IsValidPid(string s) => s!="BYE"; }
class ReplayRandom { public double[] draws; public int index; public int Next(int n) => (int)(draws[index++]*n); }
static class Globals { public static State CurTournament; public static ReplayRandom Rnd; public static Pid PID=new(); }
class PlayerClass {
 public string ID, FirstName="", LastName="";
 public int MatchPts, DraftPod=0, Faction=0;
 public bool IsPaired, PairingLocked, DropFlag;
 public Matchup TempPairingMatchup;
 public string[] history=Array.Empty<string>();
 public PlayerClass(string id) { ID=id; }
 public bool HasPlayed(string id) => history.Contains(id);
__COMPARE__
}
class TeamClass { public string Name=""; }
class Matchup {
 public PlayerClass player1, player2;
 public TeamClass team1=new(), team2=new();
 public int table; public bool IsIndividual=true;
 public Matchup(PlayerClass p1,PlayerClass p2,int t,int r,int w=-1,int l=-1) { player1=p1;player2=p2;table=t; }
__SWAP__
}
class PairingsList {
 public ArrayList matchList=new();
 public bool AddMatchup(Matchup m) { matchList.Add(m);return true; }
 public bool DeleteMatchup(Matchup m) { matchList.Remove(m);return true; }
 public void Clear()=>matchList.Clear();
 public void SortByTable() { matchList=new ArrayList(matchList.Cast<Matchup>().OrderBy(m=>m.table).ToArray()); }
__ADD__
}
class PlayerList {
 public ArrayList playerList=new(); public bool repairflag; public SortOrderTypes sort_order;
 public int incount => playerList.Cast<PlayerClass>().Count(p=>!p.DropFlag);
 public PairingsList PairWithPods(int round) => throw new NotSupportedException();
 public PairingsList Run(int round) => DoPair(round,false);
__MEMBERS__
}
class Program {
 static void Main(string[] args) {
  CultureInfo.CurrentCulture=CultureInfo.GetCultureInfo("it-IT");
  var cases=JsonDocument.Parse(File.ReadAllText(args[0])); var output=new List<object>();
  foreach(var c in cases.RootElement.EnumerateArray()) {
   var list=new PlayerList();
   foreach(var p in c.GetProperty("players").EnumerateArray()) list.playerList.Add(new PlayerClass(p.GetProperty("playerId").GetString()) {
    MatchPts=p.GetProperty("matchPoints").GetInt32(), FirstName=p.GetProperty("firstName").GetString(), LastName=p.GetProperty("lastName").GetString(),
    DropFlag=p.TryGetProperty("dropped",out var d)&&d.GetBoolean(), history=p.GetProperty("history").EnumerateArray().Select(x=>x.GetString()).ToArray()
   });
   Globals.CurTournament=new State { players=list };
   Globals.Rnd=new ReplayRandom { draws=c.GetProperty("draws").EnumerateArray().Select(x=>x.GetDouble()).ToArray() };
   var result=list.Run(c.GetProperty("round").GetInt32());
   output.Add(new { id=c.GetProperty("id").GetString(), draws=Globals.Rnd.index,
    pairings=result.matchList.Cast<Matchup>().Select(m=>new { player1Id=m.player1.ID,player2Id=m.player2.ID=="BYE"?null:m.player2.ID,isBye=m.player2.ID=="BYE" }) });
  }
  Console.Write(JsonSerializer.Serialize(output));
 }
}
'''
    for key, value in [('MEMBERS', '\n'.join(members)), ('ADD', add), ('SWAP', swap), ('COMPARE', compare)]:
        harness = harness.replace(f'__{key}__', value)
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / 'Check.csproj').write_text('<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net10.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings></PropertyGroup></Project>')
    (WORK / 'Program.cs').write_text(harness)
    cases = []
    # Authentic round histories, each exercised with independent controlled draws.
    for tid in [132, 134]:
        fixture = json.loads((ROOT / f'tests/fixtures/legacy/{tid}.json').read_text())
        for through in range(len(fixture['rounds']) + 1):
            players = [dict(playerId=pid, firstName=pid, lastName='Fixture', matchPoints=0, history=[]) for pid in fixture['players']]
            by_id = {p['playerId']: p for p in players}
            for rd in fixture['rounds'][:through]:
                for m in rd['matches']:
                    for row in m['legacyRows']:
                        p = by_id.get(row['playerId'])
                        if not p:
                            continue
                        p['matchPoints'] += row['gamesWon']
                        p['history'].append((m['player2Id'] or 'BYE') if p['playerId'] == m['player1Id'] else m['player1Id'])
            for seed in range(20):
                rng = random.Random(seed)
                cases.append(dict(id=f'{tid}-{through}-{seed}', round=through + 1, players=players, draws=[rng.random() for _ in range(2000)]))
    # Include dense histories, odd/even pools, drops, swaps, and recursive repairs.
    rng = random.Random(271828)
    for n in [1, 2, 3, 4, 5, 6, 9, 20, 30, 50, 60]:
        for trial in range(25):
            players = [dict(playerId=f'P{i:02}', firstName=f'Name{i}', lastName=f'Family{n-i:02}',
                            matchPoints=rng.randrange(4), history=[], dropped=(i==0 and trial%5==0)) for i in range(n)]
            for i, p in enumerate(players):
                if rng.random() < .5:
                    p['history'].append('BYE')
                for q in players[i+1:]:
                    if rng.random() < (0.7 if n < 10 else 0.15):
                        p['history'].append(q['playerId'])
                        q['history'].append(p['playerId'])
            cases.append(dict(id=f'synthetic-{n}-{trial}', round=5, players=players, draws=[rng.random() for _ in range(2000)]))
    case_path = WORK / 'cases.json'
    case_path.write_text(json.dumps(cases))
    env = dict(os.environ, DOTNET_CLI_TELEMETRY_OPTOUT='1')
    build = subprocess.run(['dotnet', 'build', str(WORK / 'Check.csproj'), '--nologo', '--verbosity', 'quiet'], capture_output=True, text=True, env=env)
    (WORK / 'build.log').write_text(build.stdout + build.stderr)
    if build.returncode:
        raise SystemExit(f'C# harness build failed: {WORK / "build.log"}')
    legacy = json.loads(subprocess.check_output(['dotnet', str(WORK / 'bin/Debug/net10.0/Check.dll'), str(case_path)], env=env, text=True))
    bridge = WORK / 'clone.mjs'
    bridge.write_text('''
import {readFileSync} from 'node:fs';
const {generatePairingPlan}=await import(process.argv[2]);
const cases=JSON.parse(readFileSync(process.argv[3],'utf8'));
console.log(JSON.stringify(cases.map(c=>{let draws=0;return {id:c.id,...generatePairingPlan(c.round,c.players,()=>c.draws[draws++]),draws}})));
''')
    clone = json.loads(subprocess.check_output(['node', '--import', 'tsx', str(bridge), str(ROOT / 'src/lib/swiss-pairing.ts'), str(case_path)], cwd=ROOT, text=True))
    differences, coverage_fixes = [], []
    for c, expected, actual in zip(cases, legacy, clone):
        if expected['pairings'] == actual['pairings'] and expected['draws'] == actual['draws']:
            continue
        ids = lambda pairs: [pid for p in pairs for pid in [p['player1Id'], p['player2Id']] if pid]
        wanted = sorted(p['playerId'] for p in c['players'] if not p.get('dropped'))
        detail = dict(id=c['id'], legacy=expected, web=actual)
        if sorted(ids(expected['pairings'])) != wanted and sorted(ids(actual['pairings'])) == wanted:
            missing = set(wanted) - set(ids(expected['pairings']))
            extra = set(ids(expected['pairings'])) - set(wanted)
            detail['reason'] = 'missing-active-player' if missing else 'dropped-player-reintroduced'
            detail['missing'] = sorted(missing)
            detail['extra'] = sorted(extra)
            coverage_fixes.append(detail)
        else:
            differences.append(detail)
    summary = dict(cases=len(cases), exact=len(cases)-len(differences)-len(coverage_fixes), legacyCoverageFixes=len(coverage_fixes), differences=len(differences), methods={m:sum(c['method']==m for c in clone) for m in ['standard','recursive','forced']})
    (WORK / 'comparison.json').write_text(json.dumps(dict(summary=summary, sourceSha256=hashlib.sha256((SOURCE/'PlayerList.cs').read_bytes()).hexdigest(), membersSha256=[hashlib.sha256(m.encode()).hexdigest() for m in members+[add,swap,compare]], differences=differences, coverageFixes=coverage_fixes), indent=2))
    print(json.dumps(summary))
    if differences:
        raise SystemExit(f'Pairing discrepancies: {WORK / "comparison.json"}')


if __name__ == '__main__':
    main()
