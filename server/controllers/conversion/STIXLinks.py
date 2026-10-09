"""Represent an IMX report as a tree for legacy STIX 1 conversion.

Node exposes accessors for report attributes and relationships, ordered tree
traversal, and XML import/export. Mutable node state and recursive import helpers
are private to the implementation.
"""

import json
import os
import time

import controllers.conversion.STIXHelper as STIXHelper

__version__ = os.getenv("VERSION")
__revised__ = "5/5/2026"


class Node:
    def __init__(self, the_parent=None):
        self._id = None
        self._attribs = {}
        self._debug = False
        self._type = None
        self._guid = None
        self._parent = None
        self._children = []
        self._version = os.getenv("VERSION")
        if self._debug:
            print("STIXLinks(100)")

        if the_parent is not None:
            the_parent._children.append(self)
            self._parent = the_parent

    def get_version(self):
        """
        Returns class version
        """
        return self._version

    def set_attribs(self, the_attribs):
        """
        Sets node attributes to a given dictionary
        @param the_attribs<dict> Values associated with a GUI window
        """
        # Make sure to remove whitespace from strings
        for key, value in the_attribs.items():
            self._attribs[key] = value.strip() if isinstance(value, str) else value

    def set_guid(self, the_guid):
        """
        Sets node GUI ID to the given guid
        @param the_guid
        """
        self._guid = the_guid

    def set_type(self, the_type):
        """
        Sets node type to the window type
        @the_type<string> Either package, indicator, fqdn, file, email, mutex,
               registry, url, or link
        """
        self._type = the_type

    def get_guid(self):
        """
        Returns the GUI ID
        @return guid
        """
        return self._guid

    def get_parent(self):
        """
        Returns the parent node
        @return parent node
        """
        return self._parent

    def get_attribs(self):
        """
        Returns the attributes for this node
        @return attributes<dict>
        """
        return self._attribs

    def get_type(self):
        """
        Returns the node type
        @param<string> node type
        """
        return self._type

    def get_children(self):
        """
        Returns the child list
        @return<list> children
        """
        return self._children

    def to_dict(self):
        """
        Returns a dictionary rep of this node
        @return<dict> node equivalent of to_string
        """
        rtn = {
            "attribs": self._attribs,
            "parent": self._parent,
            "children": self._children,
            "guid": self._guid,
        }

        if self._id is not None:
            rtn["guid"] = self._id

        return rtn

    def walk(self):
        """Return this node and its descendants in preorder without shared state."""
        nodes = []
        pending = [self]
        while pending:
            node = pending.pop()
            nodes.append(node)
            pending.extend(reversed(node._children))
        return nodes

    def deploy2(self, version, stix_type, output_format="xml"):
        """Serialize this report tree as STIX 1 XML or JSON.

        The version argument is retained for compatibility with legacy callers.
        """
        tree_list = self.walk()

        stix = STIXHelper.STIXHelper(stix_type)

        if self._debug:
            self.dump()

        creators = {
            STIXHelper.FQDN_WHICH_VALUE: stix.create_fqdn,
            STIXHelper.MUTEX_WHICH_VALUE: stix.create_mutex,
            STIXHelper.FILE_WHICH_VALUE: stix.create_file,
            STIXHelper.EMAIL_WHICH_VALUE: stix.create_email,
            STIXHelper.IPV4_WHICH_VALUE: stix.create_ipv4,
            STIXHelper.IPV6_WHICH_VALUE: stix.create_ipv6,
            STIXHelper.LINK_WHICH_VALUE: stix.create_link,
            STIXHelper.NETCON_WHICH_VALUE: stix.create_netcon,
            STIXHelper.REG_WHICH_VALUE: stix.create_registry,
            STIXHelper.UA_WHICH_VALUE: stix.create_user_agent,
            STIXHelper.URL_WHICH_VALUE: stix.create_url,
        }
        stix_obj = None
        for node in tree_list:
            guid = node.get_guid()
            node_type = node.get_type()
            parent = node.get_parent()  # points to parent node
            attribs = node.get_attribs()
            if self._debug:
                print(
                    "======>STIXLinks(200): deploy: ",
                    node_type,
                    ",guid=",
                    guid,
                    ",attribs=",
                    attribs,
                    ",node=",
                    node.__class__,
                )
                print("STIXLinks(201): deploy: parent=", parent, "stix_obj=", stix_obj)

            if node_type == STIXHelper.MAIN_WHICH_VALUE:
                stix.set_main(attribs, stix_type)
            elif node_type == STIXHelper.IND_WHICH_VALUE:
                stix_obj = stix.create_indicator(attribs, guid, stix_type)
            elif create_observable := creators.get(node_type):
                stix_obj = create_observable(attribs, stix_obj, guid, stix_type)

        if output_format == "json":
            return stix.get_root().to_json()

        # Note: buffer is raw (only ASCII) convert to Unicode/UTF-8
        buffer = stix.to_xml()

        # ===========================================
        # Bug fix 20150619-03 Marlon's fix till Mitre updates this
        buffer = buffer.replace(
            '<LinkObj:Properties xsi:type="LinkObj:LinkObjectType">',
            '<cybox:Properties xsi:type="LinkObj:LinkObjectType">',
        )
        buffer = buffer.replace("</LinkObj:Properties>", "</cybox:Properties>")

        buffer = "<!-- Generated by IMX on " + time.strftime("%m/%d/%Y") + " -->\n" + buffer
        buffer = '<?xml version="1.0" encoding="utf-8" ?>\n' + buffer
        return buffer

    def import_xml(self, filename, stix_type):
        """
        Reads in an xml file and converts to link list
        Calls find_children
        Usage:  nx = node()
                nx.import_xml('ttttt.xml')
        @param<string> filename of stix xml file
        @param<string> stix_type - The type of STIX: xml or ais
        """

        links = self
        sh = STIXHelper.STIXHelper(stix_type)
        if sh.import_stix(filename):
            # Main
            links.set_attribs(sh.get_main())
            links.set_type(STIXHelper.MAIN_WHICH_VALUE)

            node_list = sh.gather()
            node_id = None
            count = 0
            # Traverse high level Indicators
            for item in node_list:
                if self._debug:
                    print("STIXLinks(300): NODE=", json.dumps(item.to_dict()))
                ind_dict = {}
                obs_dict = {}
                node_id = None
                the_dict = sh.get_attributes(item)

                if self._debug:
                    print("STIXLinks(400) import_xml: type=", type(item), "\n")
                    print("STIXLinks(500) import_xml: id=", item._id, "\n")
                    print("STIXLinks(700) import_xml: dict=", the_dict, "\n")

                if not bool(the_dict):
                    if self._debug:
                        print(
                            "STIXLinks(800) import_xml: Found composite component:",
                            type(item),
                            "\n",
                        )

                node_id = item._id
                for i in the_dict:
                    if i in ["desc", "type", "tlp", "fouo", "sighted", "phase"]:
                        ind_dict[i] = the_dict[i]
                    elif i in ["id"]:
                        node_id = the_dict[i]
                    else:
                        obs_dict[i] = the_dict[i]
                ind_node = Node(links)
                ind_dict["which"] = "indicator"
                ind_node.set_attribs(ind_dict)
                ind_node.set_type(STIXHelper.IND_WHICH_VALUE)
                if node_id is not None:
                    if self._debug:
                        print("STIXLinks(900) import_xml Processing ", node_id, "\n")
                    ind_node.set_guid(node_id)
                else:
                    ind_node.set_guid(str(count))
                count = count + 1

                if item.observable is not None:
                    self._find_children(sh, item.observable.object_, ind_node)

            if self._debug:
                # if True:
                print("------------------ import_xml---------------")
                self.dump()

            if self._debug:
                print("STIXLinks(1000) import_xml: Object count ", count, "\n")

    def _find_children(self, sh, item, parent):
        """
        Update link list with subordinate Observables
        Called from import_xml
        @param sh - A STIXHelper reference
        @param item - Expects only cybox.objects...
               Should see properties and related_objects[]
        @param parent - Link list node
        """
        if self._debug:
            print(
                "STIXLinks(1100) find_children: item=",
                type(item),
                parent,
                parent.get_guid(),
            )
            print("STIXLinks(1300) ", parent.get_guid(), json.dumps(item.to_dict()))

        if hasattr(item, "properties"):
            offset = item.properties
            obs_dict = sh.get_attributes(offset)
            if obs_dict == {} or obs_dict is None:
                return
            if hasattr(item, "relationship"):
                # print(dir(item.relationship))
                obs_dict["related"] = item.relationship.value
            obs_node = Node(parent)
            obs_node.set_guid(item.id_)
            obs_node.set_attribs(obs_dict)
            if "which" in obs_dict:
                obs_node.set_type(obs_dict["which"])
            if self._debug:
                print("STIXLinks(1400) find_children: found ", type(item), item, obs_dict)

            if hasattr(item, "related_objects"):
                for i in item.related_objects:
                    self._find_children(sh, i, obs_node)

    def dump(self):
        print("============= Links.py Link List ===============")
        mylist = self.walk()
        for child in mylist:
            print("=>", child.get_type(), "(", child, ")")
            print("   attr=", child.get_attribs())
            print("   parent=", child.get_parent())
            print("   guid=", child.get_guid())
        print("======== End Dump Link List ========")


if __name__ == "__main__":
    print("Links version:", Node().get_version())
    print(__doc__)
