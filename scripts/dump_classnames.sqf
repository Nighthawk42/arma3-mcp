comment "Writes every class Arma has loaded to the RPT log. Run by `npm run dump`.";

private _tab = toString [9];
private _total = 0;
private _read = {
    params ["_class", "_key"];
    private _entry = _class >> _key;
    if (isNumber _entry) exitWith { str getNumber _entry };
    if (isText _entry) exitWith { ((getText _entry) select [0, 200]) regexReplace ["[\t\r\n]+", " "] };
    ""
};

diag_log "##ARMAMCP##BEGIN";
{
    private _root = _x;
    {
        private _class = _x;
        private _fields = [
            _root,
            configName _class,
            configName inheritsFrom _class,
            configSourceMod _class,
            (configSourceAddonList _class) param [0, ""]
        ];
        {
            _fields pushBack ([_class, _x] call _read);
        } forEach ["displayName", "scope", "side", "faction", "editorCategory", "editorSubcategory", "model"];
        diag_log ("##ARMAMCP##CLASS" + _tab + (_fields joinString _tab));
        _total = _total + 1;
    } forEach ("true" configClasses (configFile >> _root));
} forEach ["CfgVehicles", "CfgWeapons", "CfgMagazines", "CfgAmmo", "CfgGlasses", "CfgVoice", "CfgVehicleClasses", "CfgFactionClasses", "CfgGroups", "CfgFunctions"];
diag_log ("##ARMAMCP##DONE" + _tab + (_total toFixed 0));
