Set WshShell = CreateObject("WScript.Shell")
projectPath = "C:\Users\xuanw\Desktop\CODING\Java_project"
WshShell.CurrentDirectory = projectPath
WScript.Sleep 10000
WshShell.Run "javaw -cp .;lib/* AccidentService", 0, false