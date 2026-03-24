var _ = require('lodash');
var fs = require('fs');
var path = require('path');

exports.checkLogin = function(req, res, next){
    var passwordConf = req.nconf.app.get('app');

    if(passwordConf && passwordConf.hasOwnProperty('password')){
        if(req.path === '/app/login' || req.path === '/app/logout' || req.path === '/app/login_action'){
            next();
        }else{
            if(req.session.loggedIn){
                next();
            }else{
                res.redirect(req.app_context + '/app/login');
            }
        }
    }else{
        next();
    }
};

exports.get_db_status = function (mongo_db, cb){
    var adminDb = mongo_db.admin ? mongo_db.admin() : mongo_db.db('admin').admin();
    var promise = adminDb.serverStatus ? adminDb.serverStatus() : adminDb;
    promise
        .then(function(status){
            cb(null, status);
        })
        .catch(function(err){
            cb('Error', null);
        });
};

exports.get_backups = function(cb){
    var junk = require('junk');
    var backupPath = path.join(__dirname, '../backups');

    fs.readdir(backupPath, function (err, files){
        cb(null, files.filter(junk.not));
    });
};

function getAdminDb(mongo_db){
    if(mongo_db.admin){
        return mongo_db.admin();
    }
    if(mongo_db.db && mongo_db.db('admin')){
        return mongo_db.db('admin').admin();
    }
    return mongo_db;
}

function getDbFromClient(mongo_db, dbName){
    if(typeof mongo_db.db === 'function'){
        return mongo_db.db(dbName);
    }
    return mongo_db;
}

function getCollStats(targetDb, collName, cb){
    Promise.all([
        targetDb.collection(collName).estimatedDocumentCount(),
        targetDb.command({collStats: collName})
    ])
        .then(function(results){
            var count = results[0];
            var stats = results[1];
            cb(null, {
                Documents: count || 0,
                Storage: stats && stats.size ? stats.size : 0
            });
        })
        .catch(function(){
            cb(null, {Documents: 0, Storage: 0});
        });
}

exports.get_db_stats = function (mongo_db, db_name, cb){
    var async = require('async');
    var db_obj = {};
    var adminDb = getAdminDb(mongo_db);

    if(db_name == null){
        adminDb.listDatabases()
            .then(function(db_list){
                if(db_list !== undefined){
                    async.forEachOf(exports.order_object(db_list.databases), function (value, key, callback){
                        exports.order_object(db_list.databases);
                        var skipped_dbs = ['null', 'admin', 'local'];
                        if(skipped_dbs.indexOf(value.name) === -1){
                            var tempDBName = value.name;
                            var targetDb = getDbFromClient(mongo_db, tempDBName);
                            targetDb.listCollections().toArray()
                                .then(function(coll_list){
                                    var coll_obj = {};
                                    async.forEachOf(exports.cleanCollections(coll_list), function (value, key, callback){
                                        getCollStats(targetDb, value, function(err, stats){
                                            coll_obj[value] = stats;
                                            callback();
                                        });
                                    }, function (err){
                                        if(err) console.error(err.message);
                                        db_obj[value.name] = exports.order_object(coll_obj);
                                        callback();
                                    });
                                })
                                .catch(function(err){
                                    callback();
                                });
                        }else{
                            callback();
                        }
                    }, function (err){
                        if(err) console.error(err.message);
                        cb(null, exports.order_object(db_obj));
                    });
                }else{
                    cb(null, null);
                }
            })
            .catch(function(err){
                cb('User is not authorised', null);
            });
    }else{
        var targetDb = getDbFromClient(mongo_db, db_name);
        targetDb.listCollections().toArray()
            .then(function(coll_list){
                var coll_obj = {};
                async.forEachOf(exports.cleanCollections(coll_list), function (value, key, callback){
                    getCollStats(targetDb, value, function(err, stats){
                        coll_obj[value] = stats;
                        callback();
                    });
                }, function (err){
                    if(err) console.error(err.message);
                    db_obj[db_name] = exports.order_object(coll_obj);
                    cb(null, db_obj);
                });
            })
            .catch(function(err){
                db_obj[db_name] = {};
                cb(null, db_obj);
            });
    }
};

exports.get_db_list = function (uri, mongo_db, cb){
    var async = require('async');
    var adminDb = getAdminDb(mongo_db);
    var db_arr = [];

    if(uri.database === undefined || uri.database === null){
        adminDb.listDatabases()
            .then(function(db_list){
                if(db_list !== undefined){
                    async.forEachOf(db_list.databases, function (value, key, callback){
                        var skipped_dbs = ['null', 'admin', 'local'];
                        if(skipped_dbs.indexOf(value.name) === -1){
                            db_arr.push(value.name);
                        }
                        callback();
                    }, function (err){
                        if(err) console.error(err.message);
                        exports.order_array(db_arr);
                        cb(null, db_arr);
                    });
                }else{
                    cb(null, null);
                }
            })
            .catch(function(){
                cb(null, null);
            });
    }else{
        cb(null, null);
    }
};

exports.get_id_type = function (mongo, collection, doc_id, cb){
    if(doc_id){
        var ObjectID = require('mongodb').ObjectID;
        if(ObjectID.isValid(doc_id)){
            mongo.collection(collection).findOne({_id: ObjectID(doc_id)})
                .then(function(doc){
                    if(doc){
                        cb(null, {'doc_id_type': ObjectID(doc_id), 'doc': doc});
                    }else{
                        mongo.collection(collection).findOne({_id: doc_id})
                            .then(function(doc){
                                if(doc){
                                    cb(null, {'doc_id_type': doc_id, 'doc': doc});
                                }else{
                                    cb('Document not found', {'doc_id_type': null, 'doc': null});
                                }
                            })
                            .catch(function(){
                                cb('Document not found', {'doc_id_type': null, 'doc': null});
                            });
                    }
                })
                .catch(function(){
                    mongo.collection(collection).findOne({_id: doc_id})
                        .then(function(doc){
                            if(doc){
                                cb(null, {'doc_id_type': doc_id, 'doc': doc});
                            }else{
                                cb('Document not found', {'doc_id_type': null, 'doc': null});
                            }
                        })
                        .catch(function(){
                            cb('Document not found', {'doc_id_type': null, 'doc': null});
                        });
                });
        }else{
            mongo.collection(collection).findOne({_id: parseInt(doc_id)})
                .then(function(doc){
                    if(doc){
                        cb(null, {'doc_id_type': parseInt(doc_id), 'doc': doc});
                    }else{
                        mongo.collection(collection).findOne({_id: doc_id})
                            .then(function(doc){
                                if(doc){
                                    cb(null, {'doc_id_type': doc_id, 'doc': doc});
                                }else{
                                    cb('Document not found', {'doc_id_type': null, 'doc': null});
                                }
                            })
                            .catch(function(){
                                cb('Document not found', {'doc_id_type': null, 'doc': null});
                            });
                    }
                })
                .catch(function(){
                    mongo.collection(collection).findOne({_id: doc_id})
                        .then(function(doc){
                            if(doc){
                                cb(null, {'doc_id_type': doc_id, 'doc': doc});
                            }else{
                                cb('Document not found', {'doc_id_type': null, 'doc': null});
                            }
                        })
                        .catch(function(){
                            cb('Document not found', {'doc_id_type': null, 'doc': null});
                        });
                });
        }
    }else{
        cb(null, {'doc_id_type': null, 'doc': null});
    }
};

exports.get_sidebar_list = function (mongo_db, db_name, cb){
    var async = require('async');
    var db_obj = {};
    var adminDb = getAdminDb(mongo_db);

    if(db_name == null){
        adminDb.listDatabases()
            .then(function(db_list){
                if(db_list){
                    async.forEachOf(db_list.databases, function (value, key, callback){
                        var skipped_dbs = ['null', 'admin', 'local'];
                        if(skipped_dbs.indexOf(value.name) === -1){
                            var targetDb = getDbFromClient(mongo_db, value.name);
                            targetDb.listCollections().toArray()
                                .then(function(collections){
                                    collections = exports.cleanCollections(collections);
                                    exports.order_array(collections);
                                    db_obj[value.name] = collections;
                                    callback();
                                })
                                .catch(function(){
                                    callback();
                                });
                        }else{
                            callback();
                        }
                    }, function (err){
                        if(err) console.error(err.message);
                        cb(null, exports.order_object(db_obj));
                    });
                }else{
                    cb(null, exports.order_object(db_obj));
                }
            })
            .catch(function(){
                cb(null, exports.order_object(db_obj));
            });
    }else{
        var targetDb = getDbFromClient(mongo_db, db_name);
        targetDb.listCollections().toArray()
            .then(function(collections){
                collections = exports.cleanCollections(collections);
                exports.order_array(collections);
                db_obj[db_name] = collections;
                cb(null, db_obj);
            })
            .catch(function(){
                db_obj[db_name] = [];
                cb(null, db_obj);
            });
    }
};

exports.order_object = function(unordered){
    if(unordered !== undefined){
        var ordered = {};
        var keys = Object.keys(unordered);
        exports.order_array(keys);
        keys.forEach(function (key){
            ordered[key] = unordered[key];
        });
    }
    return ordered;
};

exports.order_array = function(array){
    if(array){
        array.sort(function (a, b){
            a = a.toLowerCase();
            b = b.toLowerCase();
            if(a === b)return 0;
            if(a > b)return 1;
            return-1;
        });
    }
    return array;
};

exports.render_error = function(res, req, err, conn){
    var connection_list = req.nconf.connections.get('connections');

    var conn_string = '';
    if(connection_list[conn] !== undefined){
        conn_string = connection_list[conn].connection_string;
    }

    res.render('error', {
        message: err,
        conn: conn,
        conn_string: conn_string,
        connection_list: exports.order_object(connection_list),
        helpers: req.handlebars.helpers
    });
};

exports.cleanCollections = function(collection_list){
    var list = [];
    _.each(collection_list, function (item){
        list.push(item.name);
    });
    return list;
};

exports.get_db_stats_p = function (mongo_db, db_name){
    var async = require('async');
    var db_obj = {};
    var adminDb = getAdminDb(mongo_db);

    if(db_name == null){
        return adminDb.listDatabases()
            .then(function(db_list){
                if(db_list === undefined){
                    return {};
                }
                return new Promise(function(resolve, reject){
                    async.forEachOf(exports.order_object(db_list.databases), function (value, key, callback){
                        var skipped_dbs = ['null', 'admin', 'local'];
                        if(skipped_dbs.indexOf(value.name) === -1){
                            var targetDb = getDbFromClient(mongo_db, value.name);
                            targetDb.listCollections().toArray()
                                .then(function(coll_list){
                                    var coll_obj = {};
                                    async.forEachOf(exports.cleanCollections(coll_list), function (value, key, callback){
                                        getCollStats(targetDb, value, function(err, stats){
                                            coll_obj[value] = stats;
                                            callback();
                                        });
                                    }, function (err){
                                        if(err) console.error(err.message);
                                        db_obj[value.name] = exports.order_object(coll_obj);
                                        callback();
                                    });
                                })
                                .catch(function(){
                                    callback();
                                });
                        }else{
                            callback();
                        }
                    }, function (err){
                        if(err) console.error(err.message);
                        resolve(exports.order_object(db_obj));
                    });
                });
            });
    }else{
        var targetDb = getDbFromClient(mongo_db, db_name);
        return targetDb.listCollections().toArray()
            .then(function(coll_list){
                return new Promise(function(resolve, reject){
                    var coll_obj = {};
                    async.forEachOf(exports.cleanCollections(coll_list), function (value, key, callback){
                        getCollStats(targetDb, value, function(err, stats){
                            coll_obj[value] = stats;
                            callback();
                        });
                    }, function (err){
                        if(err) console.error(err.message);
                        db_obj[db_name] = exports.order_object(coll_obj);
                        resolve(db_obj);
                    });
                });
            });
    }
};

exports.get_sidebar_list_p = function (mongo_db, db_name){
    var async = require('async');
    var db_obj = {};
    var adminDb = getAdminDb(mongo_db);

    if(db_name == null){
        return adminDb.listDatabases()
            .then(function(db_list){
                if(!db_list){
                    return {};
                }
                return new Promise(function(resolve, reject){
                    async.forEachOf(db_list.databases, function (value, key, callback){
                        var skipped_dbs = ['null', 'admin', 'local'];
                        if(skipped_dbs.indexOf(value.name) === -1){
                            var targetDb = getDbFromClient(mongo_db, value.name);
                            targetDb.listCollections().toArray()
                                .then(function(collections){
                                    collections = exports.cleanCollections(collections);
                                    exports.order_array(collections);
                                    db_obj[value.name] = collections;
                                    callback();
                                })
                                .catch(function(){
                                    callback();
                                });
                        }else{
                            callback();
                        }
                    }, function (err){
                        if(err) console.error(err.message);
                        resolve(exports.order_object(db_obj));
                    });
                });
            });
    }else{
        var targetDb = getDbFromClient(mongo_db, db_name);
        return targetDb.listCollections().toArray()
            .then(function(collections){
                collections = exports.cleanCollections(collections);
                exports.order_array(collections);
                db_obj[db_name] = collections;
                return db_obj;
            });
    }
};

exports.get_id_type_p = function (mongo, collection, doc_id){
    return new Promise(function(resolve, reject){
        if(doc_id){
            var ObjectID = require('mongodb').ObjectID;
            if(ObjectID.isValid(doc_id)){
                mongo.collection(collection).findOne({_id: ObjectID(doc_id)})
                    .then(function(doc){
                        if(doc){
                            resolve({'doc_id_type': ObjectID(doc_id), 'doc': doc});
                        }else{
                            mongo.collection(collection).findOne({_id: doc_id})
                                .then(function(doc){
                                    if(doc){
                                        resolve({'doc_id_type': doc_id, 'doc': doc});
                                    }else{
                                        resolve({'doc_id_type': null, 'doc': null});
                                    }
                                })
                                .catch(function(){
                                    resolve({'doc_id_type': null, 'doc': null});
                                });
                        }
                    })
                    .catch(function(){
                        mongo.collection(collection).findOne({_id: doc_id})
                            .then(function(doc){
                                if(doc){
                                    resolve({'doc_id_type': doc_id, 'doc': doc});
                                }else{
                                    resolve({'doc_id_type': null, 'doc': null});
                                }
                            })
                            .catch(function(){
                                resolve({'doc_id_type': null, 'doc': null});
                            });
                    });
            }else{
                mongo.collection(collection).findOne({_id: parseInt(doc_id)})
                    .then(function(doc){
                        if(doc){
                            resolve({'doc_id_type': parseInt(doc_id), 'doc': doc});
                        }else{
                            mongo.collection(collection).findOne({_id: doc_id})
                                .then(function(doc){
                                    if(doc){
                                        resolve({'doc_id_type': doc_id, 'doc': doc});
                                    }else{
                                        resolve({'doc_id_type': null, 'doc': null});
                                    }
                                })
                                .catch(function(){
                                    resolve({'doc_id_type': null, 'doc': null});
                                });
                        }
                    })
                    .catch(function(){
                        mongo.collection(collection).findOne({_id: doc_id})
                            .then(function(doc){
                                if(doc){
                                    resolve({'doc_id_type': doc_id, 'doc': doc});
                                }else{
                                    resolve({'doc_id_type': null, 'doc': null});
                                }
                            })
                            .catch(function(){
                                resolve({'doc_id_type': null, 'doc': null});
                            });
                    });
            }
        }else{
            resolve({'doc_id_type': null, 'doc': null});
        }
    });
};