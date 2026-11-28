[Setup]
AppId={{BD736979-A4F7-4DE9-87BC-6197A412DE70}
AppName=Halo
AppVersion={#HaloVersion}
DefaultDirName={localappdata}\Programs\Halo
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
MinVersion=10.0.19041
DisableProgramGroupPage=yes
OutputBaseFilename=Halo-Windows-x64-Setup
UninstallDisplayIcon={app}\Halo.exe

[Files]
Source: "{#HaloSource}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\Halo"; Filename: "{app}\Halo.exe"
