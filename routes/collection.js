var express = require('express');
var router = express.Router();
var _ = require('lodash');
var common = require('./common');

router.all('/collection/*', common.checkLogin, function (req, res, next){
    next();
});

router.post('/collection/:conn/:db/coll_create', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;

    if(connection_list[req.params.conn] === undefined){
        res.status(400).json({'msg': req.i18n.__('Invalid connection')});
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        res.status(400).json({'msg': req.i18n.__('Invalid database name')});
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    mongo_db.createCollection(req.body.collection_name)
        .then(function(coll){
            res.status(200).json({'msg': req.i18n.__('Collection successfully created')});
        })
        .catch(function(err){
            console.error('Error creating collection: ' + err);
            res.status(400).json({'msg': req.i18n.__('Error creating collection') + ': ' + err});
        });
});

router.post('/collection/:conn/:db/:coll/coll_name_edit', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;

    if(connection_list[req.params.conn] === undefined){
        res.status(400).json({'msg': req.i18n.__('Invalid connection')});
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        res.status(400).json({'msg': req.i18n.__('Invalid database name')});
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    mongo_db.collection(req.params.coll).rename(req.body.new_collection_name, {dropTarget: false})
        .then(function(){
            res.status(200).json({'msg': req.i18n.__('Collection successfully renamed')});
        })
        .catch(function(err){
            console.error('Error renaming collection: ' + err);
            res.status(400).json({'msg': req.i18n.__('Error renaming collection') + ': ' + err});
        });
});

router.post('/collection/:conn/:db/coll_delete', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;

    if(connection_list[req.params.conn] === undefined){
        res.status(400).json({'msg': req.i18n.__('Invalid connection')});
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        res.status(400).json({'msg': req.i18n.__('Invalid database name')});
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    mongo_db.dropCollection(req.body.collection_name)
        .then(function(coll){
            res.status(200).json({'msg': req.i18n.__('Collection successfully deleted'), 'coll_name': req.body.collection_name});
        })
        .catch(function(err){
            console.error('Error deleting collection: ' + err);
            res.status(400).json({'msg': req.i18n.__('Error deleting collection') + ': ' + err});
        });
});

router.get('/collection/:conn/:db/:coll/export/:excludedID?', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;

    if(connection_list[req.params.conn] === undefined){
        common.render_error(res, req, req.i18n.__('Invalid connection name'), req.params.conn);
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        common.render_error(res, req, req.i18n.__('Invalid database name'), req.params.conn);
        return;
    }

    var exportID = {};
    if(req.params.excludedID === 'true'){
        exportID = {'_id': 0};
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    mongo_db.collection(req.params.coll).find({}, exportID).toArray()
        .then(function(data){
            if(data !== ''){
                res.set({'Content-Disposition': 'attachment; filename=' + req.params.coll + '.json'});
                res.send(JSON.stringify(data, null, 2));
            }else{
                common.render_error(res, req, req.i18n.__('Export error: Collection not found'), req.params.conn);
            }
        })
        .catch(function(err){
            common.render_error(res, req, req.i18n.__('Export error: Collection not found'), req.params.conn);
        });
});

router.post('/collection/:conn/:db/:coll/create_index', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;

    if(connection_list[req.params.conn] === undefined){
        res.status(400).json({'msg': req.i18n.__('Invalid connection')});
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        res.status(400).json({'msg': req.i18n.__('Invalid database name')});
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    var unique_bool = (req.body[1] === 'true');
    var sparse_bool = (req.body[2] === 'true');
    var options = {unique: unique_bool, background: true, sparse: sparse_bool};

    mongo_db.collection(req.params.coll).createIndex(JSON.parse(req.body[0]), options)
        .then(function(index){
            res.status(200).json({'msg': req.i18n.__('Index successfully created')});
        })
        .catch(function(err){
            console.error('Error creating index: ' + err);
            res.status(400).json({'msg': req.i18n.__('Error creating Index') + ': ' + err});
        });
});

router.post('/collection/:conn/:db/:coll/drop_index', function (req, res, next){
    var connection_list = req.app.locals.dbConnections;

    if(connection_list[req.params.conn] === undefined){
        res.status(400).json({'msg': req.i18n.__('Invalid connection')});
        return;
    }

    if(req.params.db.indexOf(' ') > -1){
        res.status(400).json({'msg': req.i18n.__('Invalid database name')});
    }

    var mongo_db = connection_list[req.params.conn].native.db(req.params.db);

    mongo_db.collection(req.params.coll).indexes()
        .then(function(indexes){
            return mongo_db.collection(req.params.coll).dropIndex(indexes[req.body.index].name);
        })
        .then(function(){
            res.status(200).json({'msg': req.i18n.__('Index successfully dropped')});
        })
        .catch(function(err){
            console.error('Error dropping Index: ' + err);
            res.status(400).json({'msg': req.i18n.__('Error dropping Index') + ': ' + err});
        });
});

module.exports = router;