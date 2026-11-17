#!/usr/bin/env python3
"""Compare extracted legacy calculation bodies with Mantis 2.0 on anonymous fixtures.

Requires ILSpy output in .legacy-local/decompilation/Mantis/Mantis,
.NET SDK 10, npm dependencies. Does not execute Mantis.exe or access databases.
The C# bodies are copied from local decompilation; only `override` is removed.
Minimal in-memory types replace Windows Forms/database dependencies.
This is an extracted-method experiment, not a full legacy executable replay.
"""
import hashlib
import json
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent.parent
WORK = ROOT / ".legacy-local/decompilation/standings-check"
SOURCE = ROOT / ".legacy-local/decompilation/Mantis/Mantis/PlayerClass.cs"


def member(source, signature):
    start = source.index(signature)
    opening = source.index("{", start)
    depth = 1
    end = opening + 1
    while depth:
        depth += (source[end] == "{") - (source[end] == "}")
        end += 1
    return source[start:end].replace("public override ", "public ")


def main():
    source = SOURCE.read_text()
    signatures = ["public override int MatchPts\n", "public override void CalcTB3()",
                  "public override void CalcTB1(object source_list)",
                  "public override void CalcTB2(object source_list)"]
    members = [member(source, signature) for signature in signatures]
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "Check.csproj").write_text('<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net10.0</TargetFramework><ImplicitUsings>enable</ImplicitUsings></PropertyGroup></Project>')
    harness = r"""
using System.Text.Json;
using System.Collections;
class State { public int ActiveRound; public int outstandingMatches; public int PlayoffCount; }
static class Globals { public static State CurTournament = new(); }
class MatchResult { public string OppID; public int GamesWon, GamesLost, Round; }
class PlayerList {
    public List<PlayerClass> players = new();
    public PlayerClass Find(string id) => players.Find(p => p.ID == id);
}
class PlayerClass {
    public string ID;
    public int Tiebreaker0, Tiebreaker1, Tiebreaker2, Tiebreaker3;
    public ArrayList Matches = new();
__MEMBERS__
}
class Program {
 static void Main(string[] args) {
    var cases = JsonDocument.Parse(File.ReadAllText(args[0]));
    var output = new List<object>();
    foreach(var c in cases.RootElement.EnumerateArray()) {
        Globals.CurTournament = new State { ActiveRound=c.GetProperty("round").GetInt32(), outstandingMatches=c.TryGetProperty("outstanding", out var pending) ? pending.GetInt32() : 0, PlayoffCount=0 };
        var list = new PlayerList();
        foreach(var id in c.GetProperty("players").EnumerateArray()) list.players.Add(new PlayerClass { ID=id.GetString() });
        foreach(var m in c.GetProperty("matches").EnumerateArray())
            foreach(var row in m.GetProperty("legacyRows").EnumerateArray()) {
                var p = list.Find(row.GetProperty("playerId").GetString());
                if(p == null) continue;
                string first=m.GetProperty("player1Id").GetString();
                string second=m.GetProperty("player2Id").ValueKind==JsonValueKind.Null ? "BYE" : m.GetProperty("player2Id").GetString();
                p.Matches.Add(new MatchResult { OppID=p.ID==first ? second : first,
                    GamesWon=row.GetProperty("gamesWon").GetInt32(), GamesLost=row.GetProperty("gamesLost").GetInt32(), Round=m.GetProperty("roundNumber").GetInt32() });
            }
        foreach(var p in list.players) p.CalcTB3();
        foreach(var p in list.players) p.CalcTB1(list);
        foreach(var p in list.players) p.CalcTB2(list);
        output.Add(new { id=c.GetProperty("id").GetString(), standings=list.players.Select(p=>new { playerId=p.ID, matchPoints=p.MatchPts, tiebreaker1=p.Tiebreaker1, tiebreaker2=p.Tiebreaker2, tiebreaker3=p.Tiebreaker3 }).ToArray() });
    }
    Console.Write(JsonSerializer.Serialize(output));
 }
}
"""
    (WORK / "Program.cs").write_text(harness.replace("__MEMBERS__", "\n".join(members)))
    cases = []
    for tid in [132, 134]:
        fixture = json.loads((ROOT / f"tests/fixtures/legacy/{tid}.json").read_text())
        history = []
        for round_data in fixture["rounds"]:
            history += [dict(m, roundNumber=round_data["number"]) for m in round_data["matches"]]
            cases.append(dict(id=f'{tid}-round-{round_data["number"]}', round=round_data["number"], players=fixture["players"], matches=list(history)))
    def match(p1, p2, won, lost, rd, result='P1_WIN', bye=False):
        rows = [dict(playerId=p1, gamesWon=won, gamesLost=lost)]
        if p2:
            rows.append(dict(playerId=p2, gamesWon=lost, gamesLost=won))
        return dict(player1Id=p1, player2Id=p2, roundNumber=rd, isBye=bye,
                    result=result, legacyRows=rows)
    completed = [match('A', 'B', 1, 0, 1), match('C', 'D', 1, 1, 1, 'DRAW')]
    cases += [
        dict(id='incomplete-active-round', round=2, outstanding=1, players=['A','B','C','D','E'],
             matches=completed+[match('A','C',0,1,2,'P2_WIN'), match('B','D',-1,-1,2,'PENDING'), match('E',None,1,0,2,bye=True)]),
        dict(id='technical-loss-and-bye', round=3, players=['A','B','C','D','E'],
             matches=completed+[match('A',None,0,1,3,'P2_WIN'), match('E',None,1,0,3,bye=True)]),
        dict(id='raw-games-won-and-draw', round=2, players=['A','B','C','D'],
             matches=completed+[match('A','C',4,2,2)]),
    ]
    case_path = WORK / "cases.json"
    case_path.write_text(json.dumps(cases))
    env = dict(os.environ, DOTNET_CLI_TELEMETRY_OPTOUT="1")
    build = subprocess.run(["dotnet", "build", str(WORK / "Check.csproj"), "--nologo", "--verbosity", "quiet"], capture_output=True, text=True, env=env)
    (WORK / "build.log").write_text(build.stdout + build.stderr)
    build.check_returncode()
    legacy = json.loads(subprocess.check_output(["dotnet", str(WORK / "bin/Debug/net10.0/Check.dll"), str(case_path)], text=True, env=env))
    bridge = WORK / "clone.mjs"
    bridge.write_text("""
import {readFileSync} from 'node:fs';
const {calculateStandings}=await import(process.argv[2]);
const cases=JSON.parse(readFileSync(process.argv[3],'utf8'));
console.log(JSON.stringify(cases.map(c=>({id:c.id,standings:calculateStandings(c.players,c.matches.map(m=>({
 ...m,result:m.result??(m.isBye||m.winnerId===m.player1Id?'P1_WIN':m.winnerId===m.player2Id?'P2_WIN':'DRAW'),
 gamesWon1:m.legacyRows.find(r=>r.playerId===m.player1Id).gamesWon,
 gamesWon2:m.legacyRows.find(r=>r.playerId===m.player1Id).gamesLost
})))}))));
""")
    clone = json.loads(subprocess.check_output(["node", "--import", "tsx", str(bridge), str(ROOT / "src/lib/standings.ts"), str(case_path)], cwd=ROOT, text=True))
    summaries = []
    details = []
    for expected, actual in zip(legacy, clone):
        by_id = {p["playerId"]:p for p in actual["standings"]}
        rows = []
        for legacy_row in expected["standings"]:
            current = by_id[legacy_row["playerId"]]
            rows.append(dict(playerId=legacy_row["playerId"], legacy=legacy_row, clone=current))
        summary = dict(id=expected["id"], players=len(rows),
            pointsDiffer=sum(r["legacy"]["matchPoints"]!=r["clone"]["matchPoints"] for r in rows),
            tiebreakersDiffer=sum(any(r["legacy"][f"tiebreaker{i}"]!=r["clone"][f"tiebreaker{i}"] for i in [1,2,3]) for r in rows))
        summaries.append(summary)
        details.append(dict(summary=summary,rows=rows))
        print(json.dumps(summary))
    result = dict(scope="Extracted MatchPts/CalcTB3/CalcTB1/CalcTB2; individual Swiss rounds, incomplete active rounds, BYE, technical losses, draws and raw GamesWon. No original UI/runtime execution; no ordering-of-exact-ties guarantee.",
        sourceSha256=hashlib.sha256(SOURCE.read_bytes()).hexdigest(),
        extractedMembersSha256=[hashlib.sha256(m.encode()).hexdigest() for m in members],
        summaries=summaries,details=details)
    (WORK / "comparison.json").write_text(json.dumps(result, indent=2))
    total = sum(s["players"] for s in summaries)
    print(f"Compared {len(summaries)} checkpoints / {total} player-rounds. Details: {WORK / 'comparison.json'}")
    if any(s["pointsDiffer"] or s["tiebreakersDiffer"] for s in summaries):
        raise SystemExit("Standings discrepancies found; inspect comparison.json")


if __name__ == "__main__":
    main()
