var _ = require('lodash');

function serverMonitoringCleanup(db, conn){
    var exclude = {
        eventDate: 0,
        pid: 0,
        version: 0,
        uptime: 0,
        network: 0,
        connectionName: 0,
        connections: 0,
        memory: 0,
        dataRetrieved: 0,
        docCounts: 0
    };

    var retainedRecords = (24 * 60) * 60 / 30;

    db.find({connectionName: conn}).skip(retainedRecords).sort({eventDate: -1}).projection(exclude).exec(function (err, serverEvents){
        var idArray = [];
        _.each(serverEvents, function(value, key){
            idArray.push(value._id);
        });

        db.remove({'_id': {'$in': idArray}}, {multi: true}, function (err, newDoc){});
    });
};

var currDocCounts = {
    queried: 0,
    inserted: 0,
    deleted: 0,
    updated: 0
};

exports.serverMonitoring = function (monitoringDB, dbs){
    if(dbs){
        Object.keys(dbs).forEach(function(key){
            var client = dbs[key].native;
            var adminDb = client.db('admin').admin();

            adminDb.serverStatus()
                .then(function(info){
                    var dataRetrieved = false;
                    if(info){
                        dataRetrieved = true;
                    }

                    var docCounts = '';
                    var activeClients = '';
                    var pid = 'N/A';
                    var version = 'N/A';
                    var uptime = 'N/A';
                    var connections = '';
                    var memory = '';

                    if(info){
                        docCounts = info.metrics ? getDocCounts(currDocCounts, info.metrics.document) : 0;
                        activeClients = info.globalLock ? info.globalLock.activeClients : 0;
                        pid = info.pid;
                        version = info.version;
                        uptime = info.uptime;
                        connections = info.connections;
                        memory = info.mem;
                    }

                    var doc = {
                        eventDate: new Date(),
                        pid: pid,
                        version: version,
                        uptime: uptime,
                        activeClients: activeClients,
                        connectionName: key,
                        connections: connections,
                        memory: memory,
                        dataRetrieved: dataRetrieved,
                        docCounts: docCounts
                    };

                    monitoringDB.insert(doc, function (err, newDoc){});
                    serverMonitoringCleanup(monitoringDB, key);
                })
                .catch(function(err){
                    console.error('Monitoring error for ' + key + ': ' + err);
                });
        });
    }
};

function getDocCounts(currCounts, newCounts){
    var newDocCounts = {
        queried: 0,
        inserted: 0,
        deleted: 0,
        updated: 0
    };

    if(currCounts.queried === 0){
        currCounts.queried = newCounts.returned;
    }else{
        newDocCounts.queried = newCounts.returned - currCounts.queried;
        currCounts.queried = newCounts.returned;
    }

    if(currCounts.inserted === 0){
        currCounts.inserted = newCounts.inserted;
    }else{
        newDocCounts.inserted = newCounts.inserted - currCounts.inserted;
        currCounts.inserted = newCounts.inserted;
    }

    if(currCounts.deleted === 0){
        currCounts.deleted = newCounts.deleted;
    }else{
        newDocCounts.deleted = newCounts.deleted - currCounts.deleted;
        currCounts.deleted = newCounts.deleted;
    }

    if(currCounts.updated === 0){
        currCounts.updated = newCounts.updated;
    }else{
        newDocCounts.updated = newCounts.updated - currCounts.updated;
        currCounts.updated = newCounts.updated;
    }

    return newDocCounts;
}