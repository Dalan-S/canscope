; CANscope installer (Inno Setup 6). BUILD.bat compiles this automatically when Inno Setup is installed,
; or open it in the Inno Setup Compiler and press Compile. Output: installer\Output\CANscope-Setup-<version>.exe
#define MyAppName "CANscope"
#define MyAppVersion "1.0.0"
#define MyAppPublisher "Your Name or Company"
#define MyAppURL "https://example.com/canscope"
#define MyAppExe "CANscope.exe"

[Setup]
AppId={{8C1E5A2B-3F47-4D2E-9A61-C4B7E2D1A9F3}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
LicenseFile=EULA.txt
OutputDir=Output
OutputBaseFilename=CANscope-Setup-{#MyAppVersion}
SetupIconFile=..\build\icon.ico
UninstallDisplayIcon={app}\{#MyAppExe}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
ChangesAssociations=yes
PrivilegesRequiredOverridesAllowed=dialog
CloseApplications=yes

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "openwith"; Description: "Add CANscope to ""Open with"" for CAN logs (.mf4 .blf .asc .trc .mdf)"; GroupDescription: "File types:"

[Files]
Source: "..\dist\win-unpacked\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "EULA.txt"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExe}"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExe}"; Tasks: desktopicon

[Registry]
; .canproj projects open in CANscope
Root: HKA; Subkey: "Software\Classes\.canproj"; ValueType: string; ValueName: ""; ValueData: "CANscope.Project"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\CANscope.Project"; ValueType: string; ValueName: ""; ValueData: "CANscope Project"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\CANscope.Project\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\{#MyAppExe},0"
Root: HKA; Subkey: "Software\Classes\CANscope.Project\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExe}"" ""%1"""
; optional "Open with CANscope" for log files (does not take over existing defaults)
Root: HKA; Subkey: "Software\Classes\CANscope.Log"; ValueType: string; ValueName: ""; ValueData: "CAN log"; Flags: uninsdeletekey; Tasks: openwith
Root: HKA; Subkey: "Software\Classes\CANscope.Log\DefaultIcon"; ValueType: string; ValueName: ""; ValueData: "{app}\{#MyAppExe},0"; Tasks: openwith
Root: HKA; Subkey: "Software\Classes\CANscope.Log\shell\open\command"; ValueType: string; ValueName: ""; ValueData: """{app}\{#MyAppExe}"" ""%1"""; Tasks: openwith
Root: HKA; Subkey: "Software\Classes\.mf4\OpenWithProgids"; ValueType: string; ValueName: "CANscope.Log"; ValueData: ""; Flags: uninsdeletevalue; Tasks: openwith
Root: HKA; Subkey: "Software\Classes\.mdf\OpenWithProgids"; ValueType: string; ValueName: "CANscope.Log"; ValueData: ""; Flags: uninsdeletevalue; Tasks: openwith
Root: HKA; Subkey: "Software\Classes\.blf\OpenWithProgids"; ValueType: string; ValueName: "CANscope.Log"; ValueData: ""; Flags: uninsdeletevalue; Tasks: openwith
Root: HKA; Subkey: "Software\Classes\.asc\OpenWithProgids"; ValueType: string; ValueName: "CANscope.Log"; ValueData: ""; Flags: uninsdeletevalue; Tasks: openwith
Root: HKA; Subkey: "Software\Classes\.trc\OpenWithProgids"; ValueType: string; ValueName: "CANscope.Log"; ValueData: ""; Flags: uninsdeletevalue; Tasks: openwith

[Run]
Filename: "{app}\{#MyAppExe}"; Description: "Launch {#MyAppName}"; Flags: nowait postinstall skipifsilent
