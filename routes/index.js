var express = require('express');
var router = express.Router();
var _ = require('lodash');
var common = require('./common');

router.all('/*', common.checkLogin, function (req, res, next){
    next();
});

router.all('/', common.checkLogin, function (req, res, next){
    res.redirect(req.app_context + '/app/');
});

router.all('/app/*', common.checkLogin, function (req, res, next){
    next();
});

router.get('/app/', function (req, res, next){
    var connection_list = req.nconf.connections.get('connections');

    if(connection_list){
        if(Object.keys(connection_list).length > 0){
            var first_conn = Object.keys(connection_list)[0];
            res.redirect(req.app_context + '/app/' + first_conn);
            return;
        }
    }
    res.redirect(req.app_context + '/app/connection_list');
    return;
});

router.get('/app/login', function (req, res, next){
    var passwordConf = req.nconf.app.get('app');

    if(passwordConf && passwordConf.hasOwnProperty('password')){
        res.render('login', {
            message: '',
            helpers: req.handlebars.helpers
        });
    }else{
        res.redirect(req.app_context + '/');
    }
});

router.get('/app/logout', function (req, res, next){
    req.session.loggedIn = null;
    res.redirect(req.app_context + '/app');
});

router.post('/app/login_action', function (req, res, next){
    var passwordConf = req.nconf.app.get('app');

    if(passwordConf && passwordConf.hasOwnProperty('password')){
        if(req.body.inputPassword === passwordConf.password){
            req.session.loggedIn = true;
            res.redirect(req.app_context + '/');
        }else{
            res.render('login', {
                message: 'Password is incorrect',
                helpers: req.handlebars.helpers
            });
        }
    }else{
        res.redirect(req.app_context + '/');
    }
});

router.get('/app/connection_list', function (req, res, next){
    var connection_list = req.nconf.connections.get('connections');

    res.render('connections', {
        message: '',
        editor: true,
        connection_list: common.order_object(connection_list),
        helpers: req.handlebars.helpers
    });
});

router.get('/app/monitoring/:conn/', function (req, res, next){
    var monitoringMessage = '';
    var monitoringRequired = true;
    if(req.nconf.app.get('app:monitoring') === false){
        monitoringRequired = false;
        monitoringMessage = 'Monitoring has been switched off in the config. Please enable or remove if you want this feature.';
    }

    res.render('monitoring', {
        message: monitoringMessage,
        monitoring: monitoringRequired,
        conn_name: req.params.conn,
        helpers: req.handlebars.helpers
    });
});

router.get('/app/:conn', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;
    var MongoURI = require('mongo-uri');

    if(!connection_list || Object.keys(connection_list).length === 0){
        res.redirect(req.app_context + '/app');
        return;
    }

    if(connection_list[req.params.conn] === undefined){
        common.render_error(res, req, req.i18n.__('Invalid connection name'), req.params.conn);
        return;
    }

    var conn_string = connection_list[req.params.conn].connString;
    var uri = MongoURI.parse(conn_string);

    if(uri.database){
        res.redirect(req.app_context + '/app/' + req.params.conn + '/' + uri.database);
        return;
    }

    var mongo_db = connection_list[req.params.conn].native;

    common.get_db_status(mongo_db, function (err, db_status){
        common.get_backups(function(err, backup_list){
            common.get_db_stats(mongo_db, uri.database, function (err, db_stats){
                common.get_sidebar_list(mongo_db, uri.database, function (err, sidebar_list){
                    common.get_db_list(uri, mongo_db, function (err, db_list){
                        res.render('conn', {
                            conn_list: common.order_object(connection_list),
                            db_stats: db_stats,
                            db_status: db_status,
                            conn_name: req.params.conn,
                            sidebar_list: sidebar_list,
                            db_list: db_list,
                            backup_list: backup_list,
                            helpers: req.handlebars.helpers,
                            session: req.session
                        });
                    });
                });
            });
        });
    });
});

router.get('/app/:conn/:db', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;

    if(connection_list[req.params.conn] === undefined){
        common.render_error(res, req, req.i18n.__('Invalid connection name'), req.params.conn);
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        common.render_error(res, req, req.i18n.__('Invalid database name'), req.params.conn);
        return;
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    Promise.all([
        common.get_db_stats_p(mongo_db, req.params.db),
        common.get_sidebar_list_p(mongo_db, req.params.db),
        mongo_db.command({usersInfo: 1}),
        mongo_db.listCollections().toArray()
    ])
        .then(function(results){
            var db_stats = results[0];
            var sidebar_list = results[1];
            var conn_users = results[2];
            var collection_list = results[3];

            res.render('db', {
                conn_name: req.params.conn,
                conn_list: common.order_object(connection_list),
                db_stats: db_stats,
                conn_users: conn_users,
                coll_list: common.cleanCollections(collection_list),
                db_name: req.params.db,
                show_db_name: true,
                sidebar_list: sidebar_list,
                helpers: req.handlebars.helpers,
                session: req.session
            });
        })
        .catch(function(err){
            console.error('Error loading database: ' + err);
            common.render_error(res, req, 'Error loading database: ' + err, req.params.conn);
        });
});

router.get('/app/:conn/:db/:coll/', function (req, res, next){
    res.redirect(req.app_context + '/app/' + req.params.conn + '/' + req.params.db + '/' + req.params.coll + '/view/1');
});

router.get('/app/:conn/:db/:coll/view/', function (req, res, next){
    res.redirect(req.app_context + '/app/' + req.params.conn + '/' + req.params.db + '/' + req.params.coll + '/view/1');
});

router.get('/app/:conn/:db/:coll/view/:page_num', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;
    var docs_per_page = 5;

    if(connection_list[req.params.conn] === undefined){
        common.render_error(res, req, req.i18n.__('Invalid connection name'), req.params.conn);
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        common.render_error(res, req, req.i18n.__('Invalid database name'), req.params.conn);
        return;
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    Promise.all([
        mongo_db.listCollections().toArray(),
        common.get_sidebar_list_p(mongo_db, req.params.db),
        mongo_db.collection(req.params.coll).countDocuments()
    ])
        .then(function(results){
            var collection_list = common.cleanCollections(results[0]);
            var sidebar_list = results[1];
            var coll_count = results[2];

            if(collection_list.indexOf(req.params.coll) === -1){
                common.render_error(res, req, 'Database or Collection does not exist', req.params.conn);
            }else{
                res.render('coll-view', {
                    conn_list: common.order_object(req.nconf.connections.get('connections')),
                    conn_name: req.params.conn,
                    db_name: req.params.db,
                    coll_name: req.params.coll,
                    coll_count: coll_count,
                    page_num: req.params.page_num,
                    key_val: req.params.key_val,
                    value_val: req.params.value_val,
                    sidebar_list: sidebar_list,
                    docs_per_page: docs_per_page,
                    helpers: req.handlebars.helpers,
                    paginate: true,
                    editor: true,
                    session: req.session
                });
            }
        })
        .catch(function(err){
            console.error('Error: ' + err);
            common.render_error(res, req, 'Database or Collection does not exist', req.params.conn);
        });
});

router.get('/app/:conn/:db/:coll/indexes', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;

    if(connection_list[req.params.conn] === undefined){
        common.render_error(res, req, req.i18n.__('Invalid connection name'), req.params.conn);
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        common.render_error(res, req, req.i18n.__('Invalid database name'), req.params.conn);
        return;
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    Promise.all([
        mongo_db.listCollections().toArray(),
        mongo_db.collection(req.params.coll).indexes(),
        common.get_sidebar_list_p(mongo_db, req.params.db)
    ])
        .then(function(results){
            var collection_list = common.cleanCollections(results[0]);
            var coll_indexes = results[1];
            var sidebar_list = results[2];

            if(collection_list.indexOf(req.params.coll) === -1){
                console.error('No collection found');
                common.render_error(res, req, 'Database or Collection does not exist', req.params.conn);
            }else{
                res.render('coll-indexes', {
                    coll_indexes: coll_indexes,
                    conn_list: common.order_object(connection_list),
                    conn_name: req.params.conn,
                    db_name: req.params.db,
                    coll_name: req.params.coll,
                    sidebar_list: sidebar_list,
                    helpers: req.handlebars.helpers,
                    editor: true,
                    session: req.session
                });
            }
        })
        .catch(function(err){
            console.error('Error: ' + err);
            common.render_error(res, req, 'Database or Collection does not exist', req.params.conn);
        });
});

router.get('/app/:conn/:db/:coll/new', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;

    if(connection_list[req.params.conn] === undefined){
        common.render_error(res, req, req.i18n.__('Invalid connection name'), req.params.conn);
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        common.render_error(res, req, req.i18n.__('Invalid database name'), req.params.conn);
        return;
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    Promise.all([
        mongo_db.listCollections().toArray(),
        common.get_sidebar_list_p(mongo_db, req.params.db)
    ])
        .then(function(results){
            var collection_list = common.cleanCollections(results[0]);
            var sidebar_list = results[1];

            if(collection_list.indexOf(req.params.coll) === -1){
                console.error('No collection found');
                common.render_error(res, req, 'Database or Collection does not exist', req.params.conn);
            }else{
                res.render('coll-new', {
                    conn_name: req.params.conn,
                    conn_list: common.order_object(connection_list),
                    coll_name: req.params.coll,
                    sidebar_list: sidebar_list,
                    db_name: req.params.db,
                    helpers: req.handlebars.helpers,
                    editor: true,
                    session: req.session
                });
            }
        })
        .catch(function(err){
            console.error('Error: ' + err);
            common.render_error(res, req, 'Database or Collection does not exist', req.params.conn);
        });
});

router.get('/app/:conn/:db/:coll/:id', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;
    var docs_per_page = 5;

    if(connection_list[req.params.conn] === undefined){
        common.render_error(res, req, req.i18n.__('Invalid connection name'), req.params.conn);
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        common.render_error(res, req, req.i18n.__('Invalid database name'), req.params.conn);
        return;
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    Promise.all([
        mongo_db.listCollections().toArray(),
        common.get_sidebar_list_p(mongo_db, req.params.db),
        mongo_db.collection(req.params.coll).countDocuments()
    ])
        .then(function(results){
            var collection_list = common.cleanCollections(results[0]);
            var sidebar_list = results[1];
            var coll_count = results[2];

            if(collection_list.indexOf(req.params.coll) === -1){
                common.render_error(res, req, 'Database or Collection does not exist', req.params.conn);
            }else{
                res.render('doc-view', {
                    conn_list: common.order_object(req.nconf.connections.get('connections')),
                    conn_name: req.params.conn,
                    db_name: req.params.db,
                    coll_name: req.params.coll,
                    coll_count: coll_count,
                    doc_id: req.params.id,
                    key_val: req.params.key_val,
                    value_val: req.params.value_val,
                    sidebar_list: sidebar_list,
                    docs_per_page: docs_per_page,
                    helpers: req.handlebars.helpers,
                    paginate: true,
                    editor: true,
                    session: req.session
                });
            }
        })
        .catch(function(err){
            console.error('Error: ' + err);
            common.render_error(res, req, 'Database or Collection does not exist', req.params.conn);
        });
});

router.get('/app/:conn/:db/:coll/edit/:doc_id', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;
    var bsonify = require('./bsonify');

    if(connection_list[req.params.conn] === undefined){
        common.render_error(res, req, req.i18n.__('Invalid connection name'), req.params.conn);
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        common.render_error(res, req, req.i18n.__('Invalid database name'), req.params.conn);
        return;
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    common.get_sidebar_list_p(mongo_db, req.params.db)
        .then(function(sidebar_list){
            return common.get_id_type_p(mongo_db, req.params.coll, req.params.doc_id)
                .then(function(result){
                    if(result.doc === undefined){
                        console.error('No document found');
                        common.render_error(res, req, req.i18n.__('Document not found'), req.params.conn);
                        return null;
                    }
                    if(err){
                        console.error('No document found');
                        common.render_error(res, req, req.i18n.__('Document not found'), req.params.conn);
                        return null;
                    }

                    var images = [];
                    _.forOwn(result.doc, function (value, key){
                        if(value){
                            if(value.toString().substring(0, 10) === 'data:image'){
                                images.push({'field': key, 'src': value});
                            }
                        }
                    });

                    var videos = [];
                    _.forOwn(result.doc, function (value, key){
                        if(value){
                            if(value.toString().substring(0, 10) === 'data:video'){
                                videos.push({'field': key, 'src': value, 'type': value.split(';')[0].replace('data:', '')});
                            }
                        }
                    });

                    var audio = [];
                    _.forOwn(result.doc, function (value, key){
                        if(value){
                            if(value.toString().substring(0, 10) === 'data:audio'){
                                audio.push({'field': key, 'src': value});
                            }
                        }
                    });

                    res.render('coll-edit', {
                        conn_name: req.params.conn,
                        db_name: req.params.db,
                        conn_list: common.order_object(req.nconf.connections.get('connections')),
                        sidebar_list: sidebar_list,
                        coll_name: req.params.coll,
                        coll_doc: bsonify.stringify(result.doc, null, '    '),
                        helpers: req.handlebars.helpers,
                        editor: true,
                        images_fields: images,
                        video_fields: videos,
                        audio_fields: audio,
                        session: req.session
                    });
                });
        })
        .catch(function(err){
            console.error('Error: ' + err);
            common.render_error(res, req, req.i18n.__('Document not found'), req.params.conn);
        });
});

module.exports = router;