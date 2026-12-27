-- Lifecycle only. No files, hooks or server methods.
local millennium = require("millennium")
return { on_load = function() millennium.ready() end }
