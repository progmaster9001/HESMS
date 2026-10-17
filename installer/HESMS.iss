; HESMS-Setup.exe: sets up a Windows 10/11 (or Server 2016+) PC as the HESMS server - what
; PRODUCTION.md Parts 1-4 describe by hand. Built by installer\build.ps1 (with Inno Setup 6), which
; fills in the defines below; it isn't meant to be compiled on its own.
;
; The wizard asks for the server's address, the first Admin account, the database's name, where
; backups go and the
; sidebar's name and logo (asked again on an update, filled in with the current ones); copies
; the app, Node.js, Caddy and the service host; then runs installer\setup\Install-HESMS.ps1 once per
; step (MongoDB is installed from the .msi next to this setup, or downloaded - see versions.psd1).
; Run again with a newer version, it updates in place: a backup first, then the new files, keeping
; backend\.env and the data. An update from when the app was named HHESMS moves the install from a
; folder of that name to one named HESMS (Move-Install.ps1) and replaces its HHESMS services, tasks
; and shortcuts with HESMS ones.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef Staging
  #define Staging "out\staging"
#endif
#ifndef OutputDir
  #define OutputDir "out"
#endif

[Setup]
AppId={{112E3EC1-0A18-4EFD-82AF-D3F78219BE28}
AppName=HESMS
AppVersion={#AppVersion}
AppVerName=HESMS {#AppVersion}
AppPublisher=HESMS
AppComments=Hospital Employee and Scheduling Management System
VersionInfoDescription=HESMS (Hospital Employee and Scheduling Management System) setup
; New installs: C:\HESMS. Updates: where it is - unless that's a folder named HHESMS, then beside it as
; HESMS (DefaultDir); the folder page only shows for a new install (ShouldSkipPage).
DefaultDirName={code:DefaultDir}
DisableDirPage=no
UsePreviousAppDir=no
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#OutputDir}
OutputBaseFilename=HESMS-Setup-{#AppVersion}
SetupIconFile={#Staging}\hesms.ico
UninstallDisplayIcon={app}\hesms.ico
UninstallDisplayName=HESMS - Hospital Employee and Scheduling Management System
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
CloseApplications=yes
RestartApplications=no
SetupLogging=yes

[Messages]
WelcomeLabel2=This will set up [name/ver], the Hospital Employee and Scheduling Management System, on this computer.%n%nIt is recommended that you close all other applications before continuing.

[Tasks]
Name: "desktopicon"; Description: "A Server Manager shortcut on the desktop"
Name: "startmanager"; Description: "Start the Server Manager (in the tray, by the clock) when an administrator signs in"

[Files]
Source: "{#Staging}\backend\*"; DestDir: "{app}\backend"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Staging}\frontend\dist\*"; DestDir: "{app}\frontend\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Staging}\runtime\*"; DestDir: "{app}\runtime"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Staging}\installer\*"; DestDir: "{app}\installer"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#Staging}\manager\*"; DestDir: "{app}\manager"; Flags: ignoreversion recursesubdirs createallsubdirs
; The app's own icon (the Server Manager has its own): for Windows' Apps list and the browser shortcut.
Source: "{#Staging}\hesms.ico"; DestDir: "{app}"; Flags: ignoreversion
; The release notes (CHANGELOG.md, made plain by build.ps1), for the "What's new" page of an update.
Source: "{#Staging}\whats-new.txt"; Flags: dontcopy
; Moves an install from a folder named HHESMS (the app's name before) to one named HESMS.
Source: "{#Staging}\installer\Move-Install.ps1"; Flags: dontcopy
; Reads the sidebar's current name and logo for the Sidebar page of an update.
Source: "{#Staging}\installer\Read-Branding.ps1"; Flags: dontcopy

[InstallDelete]
; An update replaces these whole, so files dropped from a new version don't linger.
Type: filesandordirs; Name: "{app}\backend\src"
Type: filesandordirs; Name: "{app}\backend\scripts"
Type: filesandordirs; Name: "{app}\backend\node_modules"
Type: filesandordirs; Name: "{app}\frontend\dist"
Type: filesandordirs; Name: "{app}\runtime"
Type: filesandordirs; Name: "{app}\installer"
Type: filesandordirs; Name: "{app}\manager"
; From when the app was named HHESMS: its shortcuts and files (an update in the same folder).
Type: files; Name: "{autoprograms}\HHESMS Server Manager.lnk"
Type: files; Name: "{autoprograms}\HHESMS (open in the browser).lnk"
Type: files; Name: "{autodesktop}\HHESMS Server Manager.lnk"
Type: files; Name: "{app}\HHESMS.url"
Type: files; Name: "{app}\hhesms.ico"

[INI]
Filename: "{app}\HESMS.url"; Section: "InternetShortcut"; Key: "URL"; String: "https://{code:AppAddress}/"

[Icons]
Name: "{autoprograms}\HESMS Server Manager"; Filename: "{app}\manager\HESMS Manager.exe"
Name: "{autoprograms}\HESMS (open in the browser)"; Filename: "{app}\HESMS.url"; IconFilename: "{app}\hesms.ico"
Name: "{autodesktop}\HESMS Server Manager"; Filename: "{app}\manager\HESMS Manager.exe"; Tasks: desktopicon

[Run]
; The last page's choices, in this order (NextButtonClick relies on it). The setup's steps leave the
; app and web servers stopped; "Start HESMS now" starts them (also in a silent update), otherwise
; they start with Windows next time. The browser opens as the signed-in user, not as administrator.
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\installer\Start-HESMS.ps1"""; Description: "Start HESMS now (otherwise it starts by itself the next time Windows starts)"; StatusMsg: "Starting HESMS..."; Flags: postinstall runhidden waituntilterminated; Check: SetupSucceeded
Filename: "{app}\manager\HESMS Manager.exe"; Description: "Open the HESMS Server Manager"; Flags: postinstall nowait skipifsilent; Check: SetupSucceeded
Filename: "{app}\HESMS.url"; Description: "Open HESMS in the browser"; Flags: postinstall shellexec nowait skipifsilent runasoriginaluser; Check: SetupSucceeded

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\installer\Uninstall-HESMS.ps1"" -InstallDir ""{app}"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveServices"

[Code]
const
  PF_AVX_INSTRUCTIONS_AVAILABLE = 39;
  UNINSTALL_KEY = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{112E3EC1-0A18-4EFD-82AF-D3F78219BE28}_is1';

function IsProcessorFeaturePresent(Feature: DWORD): BOOL;
  external 'IsProcessorFeaturePresent@kernel32.dll stdcall';

function GetDriveType(RootPath: String): UINT;
  external 'GetDriveTypeW@kernel32.dll stdcall';

const
  DRIVE_FIXED = 3; { a hard drive - not a DVD/CD drive, a USB stick or a network drive }

{ Whether the folder exists or can be made, and a file can be written in it (a DVD drive or a
  read-only drive can't). }
function CanWriteTo(Dir: String): Boolean;
var
  Probe: String;
begin
  Result := False;
  if (Dir = '') or not ForceDirectories(Dir) then exit;
  Probe := AddBackslash(Dir) + 'hesms-write-test.tmp';
  if SaveStringToFile(Probe, 'test', False) then begin
    DeleteFile(Probe);
    Result := True;
  end;
end;

var
  WhatsNewPage: TOutputMsgMemoWizardPage;
  InstalledVersion: String;
  AddressPage: TInputQueryWizardPage;
  AdminPage: TInputQueryWizardPage;
  DatabasePage: TInputQueryWizardPage;
  BackupPage: TInputDirWizardPage;
  WeeklyBox: TNewCheckBox;
  DayBox, TimeBox: TNewComboBox;
  AtLabel, WhenHint: TNewStaticText;
  CopyLabel: TNewStaticText;
  CopyEdit: TNewEdit;
  CopyBrowse: TNewButton;
  BrandPage: TWizardPage;
  BrandNameEdit, BrandLogoEdit: TNewEdit;
  BrandLogoBrowse: TNewButton;
  BrandDefaultBox: TNewCheckBox;
  CurrentName, CurrentLogo: String; { an update: the sidebar's name and logo as they are (CurrentLogo: a copy in the setup's temporary folder) }
  Upgrading: Boolean;
  PreviousDir: String;
  SetupFailed: Boolean;
  FailedStep: String;

{ ---------- small helpers ---------- }

function PreviousIni(Key, Default: String): String;
begin
  { An install from when the app was named HHESMS keeps its settings in hhesms.ini. }
  if FileExists(PreviousDir + '\hesms.ini') then
    Result := GetIniString('HESMS', Key, Default, PreviousDir + '\hesms.ini')
  else
    Result := GetIniString('HHESMS', Key, Default, PreviousDir + '\hhesms.ini');
end;

{ An update from a folder named HHESMS (the app's name before) moves to one named HESMS beside it. }
function MovingFolder: Boolean;
begin
  Result := Upgrading and (CompareText(RemoveBackslashUnlessRoot(ExpandConstant('{app}')), PreviousDir) <> 0);
end;

function DefaultDir(Param: String): String;
begin
  if not Upgrading then Result := 'C:\HESMS'
  else if CompareText(ExtractFileName(PreviousDir), 'HHESMS') = 0 then Result := ExtractFilePath(PreviousDir) + 'HESMS'
  else Result := PreviousDir;
end;

{ A JSON string: backslashes and quotes escaped (the values never hold control characters). }
function JsonStr(S: String): String;
begin
  StringChangeEx(S, '\', '\\', True);
  StringChangeEx(S, '"', '\"', True);
  Result := '"' + S + '"';
end;

function JsonBool(B: Boolean): String;
begin
  if B then Result := 'true' else Result := 'false';
end;

function HasLetter(S: String): Boolean;
var I: Integer;
begin
  Result := False;
  for I := 1 to Length(S) do
    if ((S[I] >= 'a') and (S[I] <= 'z')) or ((S[I] >= 'A') and (S[I] <= 'Z')) then begin Result := True; exit; end;
end;

function HasDigit(S: String): Boolean;
var I: Integer;
begin
  Result := False;
  for I := 1 to Length(S) do
    if (S[I] >= '0') and (S[I] <= '9') then begin Result := True; exit; end;
end;

{ A database name MongoDB takes: letters, numbers, _ or -, at most 38; not one of its own. }
function IsValidDatabaseName(S: String): Boolean;
var I: Integer; C: Char;
begin
  Result := (Length(S) > 0) and (Length(S) <= 38) and (CompareText(S, 'admin') <> 0) and
    (CompareText(S, 'local') <> 0) and (CompareText(S, 'config') <> 0);
  for I := 1 to Length(S) do begin
    C := S[I];
    if not (((C >= 'a') and (C <= 'z')) or ((C >= 'A') and (C <= 'Z')) or ((C >= '0') and (C <= '9')) or (C = '_') or (C = '-')) then
      Result := False;
  end;
end;

{ Letters, numbers, dots, dashes or underscores - the app's own rule for usernames. }
function IsValidUsername(S: String): Boolean;
var I: Integer; C: Char;
begin
  Result := (Length(S) > 0) and (Length(S) <= 60);
  for I := 1 to Length(S) do begin
    C := S[I];
    if not (((C >= 'a') and (C <= 'z')) or ((C >= 'A') and (C <= 'Z')) or ((C >= '0') and (C <= '9')) or (C = '.') or (C = '-') or (C = '_')) then
      Result := False;
  end;
end;

{ The address without a typed-in https:// or trailing slash. }
function CleanAddress(S: String): String;
begin
  S := Trim(S);
  if Pos('https://', Lowercase(S)) = 1 then S := Copy(S, 9, Length(S));
  if Pos('http://', Lowercase(S)) = 1 then S := Copy(S, 8, Length(S));
  while (Length(S) > 0) and (S[Length(S)] = '/') do S := Copy(S, 1, Length(S) - 1);
  Result := S;
end;

{ This PC's IPv4 address on the network with the default gateway (the local network). }
function DetectAddress: String;
var
  OutFile: String;
  Code: Integer;
  Text: AnsiString;
begin
  Result := '';
  OutFile := ExpandConstant('{tmp}\address.txt');
  if Exec('powershell.exe',
    '-NoProfile -Command "$c = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | Select-Object -First 1; ' +
    'if ($c) { $c.IPv4Address[0].IPAddress | Out-File -Encoding ascii ''' + OutFile + ''' }"',
    '', SW_HIDE, ewWaitUntilTerminated, Code) and LoadStringFromFile(OutFile, Text) then
    Result := Trim(String(Text));
end;

function AppAddress(Param: String): String;
begin
  if Upgrading then Result := PreviousIni('Address', 'localhost')
  else Result := CleanAddress(AddressPage.Values[0]);
end;

function SetupSucceeded: Boolean;
begin
  Result := not SetupFailed;
end;

{ ---------- what's new ---------- }

{ "1.10.2" -> 1, 10, 2 (missing parts are 0). }
procedure SplitVersion(V: String; var A, B, C: Integer);
var
  P: Integer;
begin
  A := 0; B := 0; C := 0;
  P := Pos('.', V);
  if P = 0 then begin A := StrToIntDef(V, 0); exit; end;
  A := StrToIntDef(Copy(V, 1, P - 1), 0);
  V := Copy(V, P + 1, Length(V));
  P := Pos('.', V);
  if P = 0 then begin B := StrToIntDef(V, 0); exit; end;
  B := StrToIntDef(Copy(V, 1, P - 1), 0);
  C := StrToIntDef(Copy(V, P + 1, Length(V)), 0);
end;

function IsNewer(V, Than: String): Boolean;
var
  A1, B1, C1, A2, B2, C2: Integer;
begin
  SplitVersion(V, A1, B1, C1);
  SplitVersion(Than, A2, B2, C2);
  Result := (A1 > A2) or ((A1 = A2) and ((B1 > B2) or ((B1 = B2) and (C1 > C2))));
end;

{ The release notes of every version newer than the installed one, newest first. }
function WhatsNewText: String;
var
  Lines: TArrayOfString;
  I, Space: Integer;
  Version, Rest: String;
  Showing: Boolean;
begin
  Result := '';
  ExtractTemporaryFile('whats-new.txt');
  if not LoadStringsFromFile(ExpandConstant('{tmp}\whats-new.txt'), Lines) then exit;
  Showing := False;
  for I := 0 to GetArrayLength(Lines) - 1 do begin
    if Copy(Lines[I], 1, 3) = '## ' then begin
      Rest := Copy(Lines[I], 4, Length(Lines[I]));
      Space := Pos(' ', Rest);
      if Space > 0 then Version := Copy(Rest, 1, Space - 1) else Version := Rest;
      Showing := (InstalledVersion = '') or IsNewer(Version, InstalledVersion);
      if Showing then begin
        if Result <> '' then Result := Result + #13#10;
        if Space > 0 then Result := Result + 'Version ' + Version + '  (' + Trim(Copy(Rest, Space + 1, Length(Rest))) + ')' + #13#10
        else Result := Result + 'Version ' + Version + #13#10;
      end;
    end else if Showing then
      Result := Result + Lines[I] + #13#10;
  end;
  if Result = '' then Result := 'No changes listed for this version.';
end;

{ ---------- wizard ---------- }

function InitializeSetup: Boolean;
begin
  Result := True;
  if not IsProcessorFeaturePresent(PF_AVX_INSTRUCTIONS_AVAILABLE) then begin
    MsgBox('This PC''s processor lacks AVX, which MongoDB (the database) needs.' + #13#10#13#10 +
      'Use a newer PC as the HESMS server - most from 2011 on have it.', mbCriticalError, MB_OK);
    Result := False;
    exit;
  end;
  Upgrading := RegQueryStringValue(HKLM64, UNINSTALL_KEY, 'InstallLocation', PreviousDir) and
    (FileExists(AddBackslash(PreviousDir) + 'hesms.ini') or FileExists(AddBackslash(PreviousDir) + 'hhesms.ini'));
  if Upgrading then PreviousDir := RemoveBackslashUnlessRoot(PreviousDir);
  if not RegQueryStringValue(HKLM64, UNINSTALL_KEY, 'DisplayVersion', InstalledVersion) then InstalledVersion := '';
end;

procedure CopyBrowseClick(Sender: TObject);
var
  Dir: String;
begin
  Dir := Trim(CopyEdit.Text);
  if BrowseForFolder('Choose the folder for the second copy of each backup:', Dir, True) then CopyEdit.Text := Dir;
end;

procedure BrandBrowseClick(Sender: TObject);
var
  FileName: String;
begin
  FileName := Trim(BrandLogoEdit.Text);
  if GetOpenFileName('Choose the logo', FileName, '',
      'Images (*.png;*.jpg;*.jpeg;*.svg;*.gif;*.webp)|*.png;*.jpg;*.jpeg;*.svg;*.gif;*.webp', 'png') then
    BrandLogoEdit.Text := FileName;
end;

{ An update: the sidebar's name and logo as the installed version has them (Read-Branding.ps1). }
procedure ReadCurrentBranding;
var
  Dir: String;
  Lines: TArrayOfString;
  Rec: TFindRec;
  Code: Integer;
begin
  CurrentName := '';
  CurrentLogo := '';
  Dir := ExpandConstant('{tmp}\branding');
  ExtractTemporaryFile('Read-Branding.ps1');
  Exec('powershell.exe', '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{tmp}\Read-Branding.ps1') +
    '" -InstallDir "' + PreviousDir + '" -OutDir "' + Dir + '"', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if LoadStringsFromFile(Dir + '\name.txt', Lines) and (GetArrayLength(Lines) > 0) then begin
    CurrentName := Lines[0];
    if (Length(CurrentName) > 0) and (Ord(CurrentName[1]) = $FEFF) then Delete(CurrentName, 1, 1);
    CurrentName := Trim(CurrentName);
  end;
  if FindFirst(Dir + '\logo.*', Rec) then begin
    CurrentLogo := Dir + '\' + Rec.Name;
    FindClose(Rec);
  end;
end;

procedure WeeklyBoxClick(Sender: TObject);
begin
  DayBox.Enabled := WeeklyBox.Checked;
  TimeBox.Enabled := WeeklyBox.Checked;
  AtLabel.Enabled := WeeklyBox.Checked;
end;

procedure InitializeWizard;
var
  DefaultBackups: String;
  Hour: Integer;
  NameLabel, LogoLabel, LogoHint: TNewStaticText;
begin
  { An update's first page after the welcome: what changed since the installed version. }
  WhatsNewPage := CreateOutputMsgMemoPage(wpWelcome,
    'What''s new', 'HESMS {#AppVersion}',
    'Installed now: version ' + InstalledVersion + '. This update brings:', WhatsNewText);

  AddressPage := CreateInputQueryPage(wpSelectTasks,
    'Server address', 'How the other PCs, phones and devices reach this server',
    'People will open https://<this address> in their browsers. Give this PC a fixed address in the ' +
    'router first (a DHCP reservation, PRODUCTION.md 3.7) - if it changes, every bookmark and device breaks.');
  AddressPage.Add('This PC''s address on the local network:', False);
  AddressPage.Add('Tailscale address or name (optional - for use from outside the local network):', False);
  AddressPage.Add('Biometric devices'' addresses (optional, comma-separated - then only they may send punches):', False);
  AddressPage.Values[0] := DetectAddress;

  AdminPage := CreateInputQueryPage(AddressPage.ID,
    'First Admin account', 'The account to sign in with first',
    'It can set up everything else from the app: departments, positions, shift codes and other users. ' +
    'Password: at least 8 characters, with a letter and a number, not containing the username.');
  AdminPage.Add('Username:', False);
  AdminPage.Add('Full name:', False);
  AdminPage.Add('Password:', True);
  AdminPage.Add('Password again:', True);

  { The database on this PC's MongoDB: a new install only (an update keeps its database). }
  DatabasePage := CreateInputQueryPage(AdminPage.ID,
    'Database', 'Where HESMS keeps its data on this PC',
    'The name of HESMS''s database in this PC''s MongoDB. Backups are named after it.');
  DatabasePage.Add('Database name:', False);

  BackupPage := CreateInputDirPage(DatabasePage.ID,
    'Backups', 'Where the weekly backups go',
    'Each backup is the whole database - every record, document and picture - and the newest 4 are kept. ' +
    'A folder on a different disk is safer, and a second copy on another PC or drive safer still.',
    False, '');
  BackupPage.Add('Backups folder:');
  { D: only when it's a second hard drive (on many PCs, and most virtual machines, D: is the DVD drive). }
  if GetDriveType('D:\') = DRIVE_FIXED then DefaultBackups := 'D:\HESMS-backups' else DefaultBackups := 'C:\HESMS-backups';
  BackupPage.Values[0] := DefaultBackups;

  { The second copy is a plain box of its own: a folder page's boxes must all be filled in, and this
    one may stay empty. }
  CopyLabel := TNewStaticText.Create(BackupPage);
  CopyLabel.Parent := BackupPage.Surface;
  CopyLabel.Top := BackupPage.Edits[0].Top + BackupPage.Edits[0].Height + ScaleY(16);
  CopyLabel.Width := BackupPage.SurfaceWidth;
  CopyLabel.WordWrap := True;
  CopyLabel.AutoSize := True;
  CopyLabel.Caption := 'Second copy (optional - leave empty for none; another drive, or a shared folder like \\OTHER-PC\HESMS-backups):';
  CopyEdit := TNewEdit.Create(BackupPage);
  CopyEdit.Parent := BackupPage.Surface;
  CopyEdit.Top := CopyLabel.Top + CopyLabel.Height + ScaleY(4);
  CopyEdit.Left := BackupPage.Edits[0].Left;
  CopyEdit.Width := BackupPage.Edits[0].Width;
  CopyEdit.Text := '';
  CopyBrowse := TNewButton.Create(BackupPage);
  CopyBrowse.Parent := BackupPage.Surface;
  CopyBrowse.Left := BackupPage.Buttons[0].Left;
  CopyBrowse.Width := BackupPage.Buttons[0].Width;
  CopyBrowse.Height := BackupPage.Buttons[0].Height;
  CopyBrowse.Top := CopyEdit.Top + (CopyEdit.Height - CopyBrowse.Height) div 2;
  CopyBrowse.Caption := BackupPage.Buttons[0].Caption;
  CopyBrowse.OnClick := @CopyBrowseClick;

  WeeklyBox := TNewCheckBox.Create(BackupPage);
  WeeklyBox.Parent := BackupPage.Surface;
  WeeklyBox.Top := CopyEdit.Top + CopyEdit.Height + ScaleY(18);
  WeeklyBox.Width := BackupPage.SurfaceWidth;
  WeeklyBox.Caption := 'Back up automatically once a week, on:';
  WeeklyBox.Checked := True;
  WeeklyBox.OnClick := @WeeklyBoxClick;

  { Which day and time: one the server is usually on (a backup it was off for runs at the next start). }
  DayBox := TNewComboBox.Create(BackupPage);
  DayBox.Parent := BackupPage.Surface;
  DayBox.Style := csDropDownList;
  DayBox.Left := ScaleX(18);
  DayBox.Top := WeeklyBox.Top + WeeklyBox.Height + ScaleY(6);
  DayBox.Width := ScaleX(130);
  DayBox.Items.Add('Monday'); DayBox.Items.Add('Tuesday'); DayBox.Items.Add('Wednesday'); DayBox.Items.Add('Thursday');
  DayBox.Items.Add('Friday'); DayBox.Items.Add('Saturday'); DayBox.Items.Add('Sunday');
  DayBox.ItemIndex := 4;
  AtLabel := TNewStaticText.Create(BackupPage);
  AtLabel.Parent := BackupPage.Surface;
  AtLabel.Caption := 'at';
  AtLabel.Left := DayBox.Left + DayBox.Width + ScaleX(10);
  AtLabel.Top := DayBox.Top + ScaleY(4);
  TimeBox := TNewComboBox.Create(BackupPage);
  TimeBox.Parent := BackupPage.Surface;
  TimeBox.Style := csDropDownList;
  TimeBox.Left := AtLabel.Left + AtLabel.Width + ScaleX(10);
  TimeBox.Top := DayBox.Top;
  TimeBox.Width := ScaleX(90);
  for Hour := 0 to 23 do begin
    TimeBox.Items.Add(Format('%.2d:00', [Hour]));
    TimeBox.Items.Add(Format('%.2d:30', [Hour]));
  end;
  TimeBox.ItemIndex := 24; { 12:00 }
  WhenHint := TNewStaticText.Create(BackupPage);
  WhenHint.Parent := BackupPage.Surface;
  WhenHint.Left := DayBox.Left;
  WhenHint.Top := DayBox.Top + DayBox.Height + ScaleY(6);
  WhenHint.Width := BackupPage.SurfaceWidth - DayBox.Left;
  WhenHint.WordWrap := True;
  WhenHint.AutoSize := True;
  WhenHint.Caption := 'Pick a time the server is usually on. If it''s off then, the backup runs as soon as it''s next started.';

  { The sidebar's name and logo: set here, fixed in the app; an update shows the current ones. }
  if Upgrading then ReadCurrentBranding;
  BrandPage := CreateCustomPage(BackupPage.ID, 'Sidebar', 'The name and logo at the top of the app''s menu and on the sign-in page');
  NameLabel := TNewStaticText.Create(BrandPage);
  NameLabel.Parent := BrandPage.Surface;
  NameLabel.Caption := 'Name (optional):';
  BrandNameEdit := TNewEdit.Create(BrandPage);
  BrandNameEdit.Parent := BrandPage.Surface;
  BrandNameEdit.Top := NameLabel.Top + NameLabel.Height + ScaleY(4);
  BrandNameEdit.Width := BrandPage.SurfaceWidth;
  BrandNameEdit.MaxLength := 100;
  BrandNameEdit.Text := CurrentName;

  LogoLabel := TNewStaticText.Create(BrandPage);
  LogoLabel.Parent := BrandPage.Surface;
  LogoLabel.Top := BrandNameEdit.Top + BrandNameEdit.Height + ScaleY(16);
  LogoLabel.Caption := 'Logo (optional - a square PNG, JPG or SVG image):';
  BrandLogoEdit := TNewEdit.Create(BrandPage);
  BrandLogoEdit.Parent := BrandPage.Surface;
  BrandLogoEdit.Top := LogoLabel.Top + LogoLabel.Height + ScaleY(4);
  BrandLogoEdit.Width := BrandPage.SurfaceWidth - ScaleX(85);
  BrandLogoBrowse := TNewButton.Create(BrandPage);
  BrandLogoBrowse.Parent := BrandPage.Surface;
  BrandLogoBrowse.Left := BrandLogoEdit.Left + BrandLogoEdit.Width + ScaleX(10);
  BrandLogoBrowse.Width := ScaleX(75);
  BrandLogoBrowse.Height := ScaleY(23);
  BrandLogoBrowse.Top := BrandLogoEdit.Top + (BrandLogoEdit.Height - BrandLogoBrowse.Height) div 2;
  BrandLogoBrowse.Caption := 'Browse...';
  BrandLogoBrowse.OnClick := @BrandBrowseClick;

  LogoHint := TNewStaticText.Create(BrandPage);
  LogoHint.Parent := BrandPage.Surface;
  LogoHint.Top := BrandLogoEdit.Top + BrandLogoEdit.Height + ScaleY(6);
  LogoHint.Width := BrandPage.SurfaceWidth;
  LogoHint.WordWrap := True;
  LogoHint.AutoSize := True;
  if CurrentLogo <> '' then LogoHint.Caption := 'Leave it empty to keep the current logo.'
  else LogoHint.Caption := 'Leave it empty for the app''s own icon.';

  BrandDefaultBox := TNewCheckBox.Create(BrandPage);
  BrandDefaultBox.Parent := BrandPage.Surface;
  BrandDefaultBox.Top := LogoHint.Top + LogoHint.Height + ScaleY(10);
  BrandDefaultBox.Width := BrandPage.SurfaceWidth;
  BrandDefaultBox.Caption := 'Use the app''s own icon instead of the current logo';
  BrandDefaultBox.Visible := CurrentLogo <> '';
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  { An update keeps what the install was set up with (hesms.ini). }
  Result := Upgrading and ((PageID = AddressPage.ID) or (PageID = AdminPage.ID) or (PageID = DatabasePage.ID) or (PageID = BackupPage.ID));
  { What's new: only for an update (a first install has nothing to compare with). }
  if PageID = WhatsNewPage.ID then Result := not Upgrading;
  { The folder: chosen on a new install; an update stays where it is (DefaultDir). }
  if PageID = wpSelectDir then Result := Upgrading;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Username, Password, Ext: String;
  Size: Integer;
begin
  Result := True;
  if CurPageID = wpFinished then begin
    { Opening HESMS only works when it's started: the browser choice follows "Start HESMS now"
      ([Run]: start, Server Manager, browser - listed only when the setup succeeded). }
    if (WizardForm.RunList.Items.Count = 3) and not WizardForm.RunList.Checked[0] then
      WizardForm.RunList.Checked[2] := False;
  end else if CurPageID = AddressPage.ID then begin
    AddressPage.Values[0] := CleanAddress(AddressPage.Values[0]);
    AddressPage.Values[1] := CleanAddress(AddressPage.Values[1]);
    if (AddressPage.Values[0] = '') or (Pos(' ', AddressPage.Values[0]) > 0) then begin
      MsgBox('Enter this PC''s address, e.g. 192.168.1.200.', mbError, MB_OK);
      Result := False;
    end;
  end else if CurPageID = AdminPage.ID then begin
    Username := Trim(AdminPage.Values[0]);
    Password := AdminPage.Values[2];
    if not IsValidUsername(Username) then begin
      MsgBox('Enter a username of letters, numbers, dots, dashes or underscores.', mbError, MB_OK);
      Result := False;
    end else if Trim(AdminPage.Values[1]) = '' then begin
      MsgBox('Enter the Admin''s full name.', mbError, MB_OK);
      Result := False;
    end else if (Length(Password) < 8) or (Length(Password) > 200) or not HasLetter(Password) or not HasDigit(Password) then begin
      MsgBox('The password needs at least 8 characters, with at least one letter and one number.', mbError, MB_OK);
      Result := False;
    end else if Pos(Lowercase(Username), Lowercase(Password)) > 0 then begin
      MsgBox('The password can''t contain the username.', mbError, MB_OK);
      Result := False;
    end else if Password <> AdminPage.Values[3] then begin
      MsgBox('The two passwords don''t match.', mbError, MB_OK);
      Result := False;
    end;
  end else if CurPageID = DatabasePage.ID then begin
    DatabasePage.Values[0] := Trim(DatabasePage.Values[0]);
    if DatabasePage.Values[0] = '' then begin
      MsgBox('Enter a name for the database.', mbError, MB_OK);
      Result := False;
    end else if not IsValidDatabaseName(DatabasePage.Values[0]) then begin
      MsgBox('Use letters, numbers, _ or - (at most 38). admin, local and config are MongoDB''s own.', mbError, MB_OK);
      Result := False;
    end;
  end else if CurPageID = BrandPage.ID then begin
    BrandNameEdit.Text := Trim(BrandNameEdit.Text);
    BrandLogoEdit.Text := Trim(BrandLogoEdit.Text);
    if BrandLogoEdit.Text <> '' then begin
      Ext := Lowercase(ExtractFileExt(BrandLogoEdit.Text));
      if not FileExists(BrandLogoEdit.Text) then begin
        MsgBox('Can''t find ' + BrandLogoEdit.Text + '.', mbError, MB_OK);
        Result := False;
      end else if (Ext <> '.png') and (Ext <> '.jpg') and (Ext <> '.jpeg') and (Ext <> '.svg') and (Ext <> '.gif') and (Ext <> '.webp') then begin
        MsgBox('Choose a PNG, JPG, SVG, GIF or WebP image.', mbError, MB_OK);
        Result := False;
      end else if FileSize(BrandLogoEdit.Text, Size) and (Size > 2 * 1024 * 1024) then begin
        MsgBox('That image is over 2 MB. Choose a smaller one.', mbError, MB_OK);
        Result := False;
      end;
    end;
  end else if CurPageID = BackupPage.ID then begin
    CopyEdit.Text := Trim(CopyEdit.Text);
    if (CopyEdit.Text <> '') and (CompareText(RemoveBackslashUnlessRoot(CopyEdit.Text), RemoveBackslashUnlessRoot(Trim(BackupPage.Values[0]))) = 0) then begin
      MsgBox('The second copy must go somewhere else than the backups folder (or leave it empty).', mbError, MB_OK);
      Result := False;
    end else if (CopyEdit.Text <> '') and (Pos(':', CopyEdit.Text) <> 2) and (Pos('\\', CopyEdit.Text) <> 1) then begin
      MsgBox('Enter the second copy''s folder as a full path, like E:\HESMS-backups or \\OTHER-PC\HESMS-backups (or leave it empty).', mbError, MB_OK);
      Result := False;
    end else if not CanWriteTo(Trim(BackupPage.Values[0])) then begin
      MsgBox('Can''t write to ' + Trim(BackupPage.Values[0]) + '.' + #13#10#13#10 +
        'Choose a folder on a hard drive - not a DVD/CD drive or a read-only drive.', mbError, MB_OK);
      Result := False;
    end else if (CopyEdit.Text <> '') and not CanWriteTo(CopyEdit.Text) then begin
      if Pos('\\', CopyEdit.Text) = 1 then
        { A shared folder may only be writable by the account the backup will run as (PRODUCTION.md 1.6). }
        Result := MsgBox('Can''t write to ' + CopyEdit.Text + ' from here.' + #13#10#13#10 +
          'Use it anyway? (The weekly backup must then run as a Windows account that can write there.)',
          mbConfirmation, MB_YESNO) = IDYES
      else begin
        MsgBox('Can''t write to ' + CopyEdit.Text + '.' + #13#10#13#10 +
          'Choose a folder on a hard drive - not a DVD/CD drive or a read-only drive - or leave it empty.', mbError, MB_OK);
        Result := False;
      end;
    end;
  end;
end;

{ ---------- before the files are copied (updates) ---------- }

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Script, BackupDir, MongoDump, Params: String;
  Code: Integer;
begin
  Result := '';
  if not Upgrading then exit;

  { A backup before anything changes; if it fails, nothing is changed. }
  Script := PreviousDir + '\backend\scripts\backup-database.ps1';
  if FileExists(Script) then begin
    BackupDir := PreviousIni('BackupDir', 'C:\HESMS-backups');
    MongoDump := PreviousIni('MongoDump', '');
    Params := '-NoProfile -ExecutionPolicy Bypass -File "' + Script + '" -BackupDir "' + BackupDir + '"';
    if MongoDump <> '' then Params := Params + ' -MongoDump "' + MongoDump + '"';
    WizardForm.PreparingLabel.Caption := 'Backing up the database before updating...';
    WizardForm.PreparingLabel.Visible := True;
    if not Exec('powershell.exe', Params, '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then begin
      { Don't let a broken backup block the update that may fix it - but only on purpose (a silent
        update stops). }
      if SuppressibleMsgBox('The backup before updating failed (see backup.log in ' + BackupDir + ').' + #13#10#13#10 +
          'Update without a backup?', mbError, MB_YESNO or MB_DEFBUTTON2, IDNO) <> IDYES then begin
        Result := 'The backup before updating failed, so nothing was changed. See backup.log in ' + BackupDir + '.';
        exit;
      end;
    end;
  end;

  { The services and the Server Manager hold their files open: stopped here (the services started
    again by the setup steps) - by their names now, and as they were named before (HHESMS). }
  Exec('powershell.exe', '-NoProfile -Command "Stop-Service HESMS-Web, HESMS-API, HHESMS-Web, HHESMS-API -Force -ErrorAction SilentlyContinue; ' +
    'Get-Process -Name ''HESMS Manager'', ''HHESMS Manager'' -ErrorAction SilentlyContinue | Stop-Process -Force"',
    '', SW_HIDE, ewWaitUntilTerminated, Code);

  { From a folder named HHESMS: what the install keeps is copied to the new folder first (the old one
    is removed by the last setup step). If that fails, nothing has changed: the services start again. }
  if MovingFolder then begin
    WizardForm.PreparingLabel.Caption := 'Moving HESMS to ' + ExpandConstant('{app}') + '...';
    ExtractTemporaryFile('Move-Install.ps1');
    if not Exec('powershell.exe', '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{tmp}\Move-Install.ps1') +
        '" -From "' + PreviousDir + '" -To "' + ExpandConstant('{app}') + '"', '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then begin
      Exec('powershell.exe', '-NoProfile -Command "Start-Service HHESMS-Web -ErrorAction SilentlyContinue"', '', SW_HIDE, ewWaitUntilTerminated, Code);
      Result := 'Couldn''t copy the install from ' + PreviousDir + ' to ' + ExpandConstant('{app}') + ', so nothing was changed.';
      exit;
    end;
  end;
end;

{ ---------- after the files are copied: the setup steps ---------- }

{ The folder an update moved from (removed by the last setup step), or ''. }
function OldInstallDir: String;
begin
  if MovingFolder then Result := PreviousDir else Result := '';
end;

{ The Sidebar page's answers, in the settings for the setup steps. }
function BrandingJson: String;
begin
  Result :=
    '"SidebarName":' + JsonStr(Trim(BrandNameEdit.Text)) + ',' +
    '"SidebarLogo":' + JsonStr(Trim(BrandLogoEdit.Text)) + ',' +
    '"CurrentLogo":' + JsonStr(CurrentLogo) + ',' +
    '"ResetLogo":' + JsonBool(BrandDefaultBox.Visible and BrandDefaultBox.Checked) + ',';
end;

function SettingsJson: String;
var
  Weekly: Boolean;
begin
  if Upgrading then begin
    Weekly := CompareText(PreviousIni('WeeklyBackup', 'True'), 'True') = 0;
    Result := '{' +
      '"InstallDir":' + JsonStr(ExpandConstant('{app}')) + ',' +
      '"SourceDir":' + JsonStr(ExpandConstant('{src}')) + ',' +
      '"Upgrade":true,' +
      '"OldInstallDir":' + JsonStr(OldInstallDir) + ',' +
      '"Address":' + JsonStr(PreviousIni('Address', '')) + ',' +
      '"TailscaleAddress":' + JsonStr(PreviousIni('TailscaleAddress', '')) + ',' +
      '"DeviceAddresses":' + JsonStr(PreviousIni('DeviceAddresses', '')) + ',' +
      '"AdminUsername":"","AdminName":"","AdminPassword":"","DatabaseName":"",' +
      '"BackupDir":' + JsonStr(PreviousIni('BackupDir', '')) + ',' +
      '"CopyDir":' + JsonStr(PreviousIni('CopyDir', '')) + ',' +
      '"WeeklyBackup":' + JsonBool(Weekly) + ',' +
      '"BackupDay":' + JsonStr(PreviousIni('BackupDay', 'Sunday')) + ',' +
      '"BackupTime":' + JsonStr(PreviousIni('BackupTime', '02:00')) + ',' +
      BrandingJson +
      '"StartManager":' + JsonBool(WizardIsTaskSelected('startmanager')) + '}';
  end else begin
    Result := '{' +
      '"InstallDir":' + JsonStr(ExpandConstant('{app}')) + ',' +
      '"SourceDir":' + JsonStr(ExpandConstant('{src}')) + ',' +
      '"Upgrade":false,' +
      '"Address":' + JsonStr(AddressPage.Values[0]) + ',' +
      '"TailscaleAddress":' + JsonStr(AddressPage.Values[1]) + ',' +
      '"DeviceAddresses":' + JsonStr(Trim(AddressPage.Values[2])) + ',' +
      '"AdminUsername":' + JsonStr(Trim(AdminPage.Values[0])) + ',' +
      '"AdminName":' + JsonStr(Trim(AdminPage.Values[1])) + ',' +
      '"AdminPassword":' + JsonStr(AdminPage.Values[2]) + ',' +
      '"DatabaseName":' + JsonStr(Trim(DatabasePage.Values[0])) + ',' +
      '"BackupDir":' + JsonStr(Trim(BackupPage.Values[0])) + ',' +
      '"CopyDir":' + JsonStr(Trim(CopyEdit.Text)) + ',' +
      '"WeeklyBackup":' + JsonBool(WeeklyBox.Checked) + ',' +
      '"BackupDay":' + JsonStr(DayBox.Text) + ',' +
      '"BackupTime":' + JsonStr(TimeBox.Text) + ',' +
      BrandingJson +
      '"StartManager":' + JsonBool(WizardIsTaskSelected('startmanager')) + '}';
  end;
end;

{ The last few lines of install.log, to show with an error. }
function LogTail: String;
var
  Lines: TArrayOfString;
  I, First: Integer;
begin
  Result := '';
  if LoadStringsFromFile(ExpandConstant('{app}\logs\install.log'), Lines) then begin
    First := GetArrayLength(Lines) - 4;
    if First < 0 then First := 0;
    for I := First to GetArrayLength(Lines) - 1 do Result := Result + Lines[I] + #13#10;
  end;
end;

procedure RunSetupSteps;
var
  Steps, Labels, Json: TArrayOfString;
  I, Code: Integer;
  SettingsFile, Params: String;
begin
  SetArrayLength(Steps, 9);
  SetArrayLength(Labels, 9);
  Steps[0] := 'check';    Labels[0] := 'Checking this PC...';
  Steps[1] := 'mongodb';  Labels[1] := 'Installing MongoDB (the database) - this can take a few minutes...';
  Steps[2] := 'tools';    Labels[2] := 'Installing MongoDB''s backup tools...';
  Steps[3] := 'database'; Labels[3] := 'Setting up the database and its passwords...';
  Steps[4] := 'services'; Labels[4] := 'Starting the app server and the web server...';
  Steps[5] := 'admin';    Labels[5] := 'Creating the first Admin account...';
  Steps[6] := 'firewall'; Labels[6] := 'Opening the firewall for HESMS...';
  Steps[7] := 'backup';   Labels[7] := 'Scheduling the weekly backup...';
  Steps[8] := 'finish';   Labels[8] := 'Finishing...';

  { Holds the Admin password: in Setup's own temporary folder, deleted right after. }
  SettingsFile := ExpandConstant('{tmp}\settings.json');
  { UTF-8, so a name like "Hofileña" arrives as typed. }
  SetArrayLength(Json, 1);
  Json[0] := SettingsJson;
  SaveStringsToUTF8File(SettingsFile, Json, False);
  WizardForm.ProgressGauge.Style := npbstMarquee;
  for I := 0 to GetArrayLength(Steps) - 1 do begin
    WizardForm.StatusLabel.Caption := Labels[I];
    WizardForm.FilenameLabel.Caption := '';
    Params := '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\installer\Install-HESMS.ps1') +
      '" -Settings "' + SettingsFile + '" -Step ' + Steps[I];
    if not Exec('powershell.exe', Params, '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then begin
      SetupFailed := True;
      FailedStep := Labels[I];
      MsgBox('Setup couldn''t finish this step:' + #13#10 + Labels[I] + #13#10#13#10 + LogTail + #13#10 +
        'The full log: ' + ExpandConstant('{app}\logs\install.log') + #13#10 +
        'Once it''s fixed, run this setup again - it picks up where it stopped.', mbError, MB_OK);
      break;
    end;
  end;
  DeleteFile(SettingsFile);
  WizardForm.ProgressGauge.Style := npbstNormal;
end;

{ What the setup steps found that needs doing (logs\install-notes.txt), for the last page. }
function Notes: String;
var
  Lines: TArrayOfString;
  I: Integer;
begin
  Result := '';
  if LoadStringsFromFile(ExpandConstant('{app}\logs\install-notes.txt'), Lines) and (GetArrayLength(Lines) > 0) then begin
    Result := #13#10#13#10 + 'Please note:';
    for I := 0 to GetArrayLength(Lines) - 1 do
      if Trim(Lines[I]) <> '' then Result := Result + #13#10 + '- ' + Lines[I];
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then RunSetupSteps;
end;

procedure CurPageChanged(CurPageID: Integer);
var
  Text: String;
begin
  if CurPageID <> wpFinished then exit;
  if SetupFailed then begin
    WizardForm.FinishedHeadingLabel.Caption := 'HESMS isn''t ready yet';
    WizardForm.FinishedLabel.Caption := 'Setup stopped at: ' + FailedStep + #13#10#13#10 +
      'The log ' + ExpandConstant('{app}\logs\install.log') + ' says why. Fix it, then run this setup again.';
    exit;
  end;
  Text := 'HESMS is set up at https://' + AppAddress('') + #13#10#13#10;
  if not Upgrading then
    Text := Text + 'Sign in as ' + Trim(AdminPage.Values[0]) + '.' + #13#10#13#10 +
      'Other PCs and phones need the certificate in ' + ExpandConstant('{app}\certificate') +
      ' installed once (PRODUCTION.md 3.5), or they show a warning.' + #13#10#13#10 +
      'Keep these somewhere safe and private: ' + ExpandConstant('{app}\backend\.env') +
      ' and ' + ExpandConstant('{app}\config\database-admin.txt') + ' (the database passwords).'
  else
    Text := Text + 'Updated to version {#AppVersion}. A backup was made before the update.';
  Text := Text + Notes;
  WizardForm.FinishedLabel.Caption := Text;
  WizardForm.FinishedLabel.AdjustHeight;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent then
    MsgBox('HESMS was removed.' + #13#10#13#10 +
      'Kept on purpose: MongoDB with all the data, the backups, and in ' + ExpandConstant('{app}') +
      ' the settings with the database passwords (backend\.env, config\). Remove MongoDB separately ' +
      '(Settings > Apps) only if the data is no longer needed.', mbInformation, MB_OK);
end;
