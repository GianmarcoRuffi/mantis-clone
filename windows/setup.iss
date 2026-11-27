[Setup]
AppId={{946AA347-3071-4A86-BB60-CAB9D2886514}
AppName=Mantis 2.0
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\Mantis 2.0
PrivilegesRequired=lowest
ArchitecturesAllowed=x64
ArchitecturesInstallIn64BitMode=x64
MinVersion=10.0.19041
DisableProgramGroupPage=yes
DisableDirPage=yes
UninstallDisplayIcon={app}\Mantis.exe
SetupIconFile=..\public\mantis.ico
AppMutex=Local\Mantis20Desktop
CloseApplications=no
OutputDir=..\build\windows
OutputBaseFilename=Mantis-2.0-Setup-x64
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "it"; MessagesFile: "compiler:Languages\Italian.isl"

[Tasks]
Name: "desktopicon"; Description: "Crea un'icona sul desktop"
Name: "startmenuicon"; Description: "Crea un collegamento nel menu Start"; Flags: checkedonce

[InstallDelete]
; Clear obsolete files from the previous runtime during an upgrade.
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\tools"
Type: filesandordirs; Name: "{app}\prisma"

[Files]
Source: "..\build\windows\payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Run]
Filename: "{app}\MicrosoftEdgeWebview2Setup.exe"; Parameters: "/silent /install"; Description: "Installazione runtime WebView2"; Flags: waituntilterminated

[Icons]
Name: "{autodesktop}\Mantis 2.0"; Filename: "{app}\Mantis.exe"; Tasks: desktopicon
Name: "{userprograms}\Mantis 2.0"; Filename: "{app}\Mantis.exe"; Tasks: startmenuicon
