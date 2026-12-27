using Patina.Worker;

if (args is ["--version"])
{
    Console.WriteLine(Versions.Describe());
    return 0;
}

Console.Error.WriteLine("Usage: patina-worker --version\n\nNo other commands exist yet.");
return 2;
