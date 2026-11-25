#ifndef AppVersion
  #define AppVersion "0.8.0"
#endif
[Setup]
AppId={{51498C61-B9F5-4B7E-9CF7-AB72488681F2}
AppName=Un ratito
AppVersion={#AppVersion}
AppPublisher=joeworld
AppPublisherURL=https://github.com/joeworld/un-ratito
DefaultDirName={localappdata}\Programs\UnRatito
DefaultGroupName=Un ratito
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=..\release
OutputBaseFilename=Un-ratito-{#AppVersion}-Windows-x64-Setup
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\UnRatito.exe
LicenseFile=..\LICENSE
InfoBeforeFile=windows-info.txt
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
DisableProgramGroupPage=yes
[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
[Tasks]
Name: "desktopicon"; Description: "Crear un acceso directo en el escritorio"; Flags: checkedonce
[Files]
Source: "..\dist\UnRatito\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\build\resources\MicrosoftEdgeWebview2Setup.exe"; Flags: dontcopy
[Icons]
Name: "{group}\Un ratito"; Filename: "{app}\UnRatito.exe"
Name: "{autodesktop}\Un ratito"; Filename: "{app}\UnRatito.exe"; Tasks: desktopicon
[Run]
Filename: "{app}\UnRatito.exe"; Description: "Abrir Un ratito"; Flags: nowait postinstall skipifsilent
[Code]
function HasWebView2: Boolean;
var Version: String;
begin
  Result := (RegQueryStringValue(HKLM32, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0'));
  if not Result then
    Result := (RegQueryStringValue(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0'));
end;
function PrepareToInstall(var NeedsRestart: Boolean): String;
var ExitCode: Integer;
begin
  Result := '';
  if not HasWebView2 then begin
    WizardForm.StatusLabel.Caption := 'Instalando Microsoft WebView2. Este paso necesita internet…';
    ExtractTemporaryFile('MicrosoftEdgeWebview2Setup.exe');
    if not Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'), '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, ExitCode) or not HasWebView2 then
      Result := 'No se pudo instalar Microsoft WebView2. Comprueba la conexión a internet y vuelve a intentarlo. También puedes instalar WebView2 desde la web oficial de Microsoft.';
  end;
end;
